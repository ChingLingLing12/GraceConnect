const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const mongoose = require("mongoose");
const jwt = require("jsonwebtoken");
const { app } = require("../app");

let server, url, admin, member;
const ministry = "youth";

before(async () => {
  // Never use the application's configured database for tests.
  const uri = process.env.TEST_MONGO_URI || "mongodb://127.0.0.1:27017";
  assert.match(uri, /^mongodb:\/\/(127\.0\.0\.1|localhost)(:|\/|$)/);
  await mongoose.connect(uri, { dbName: "removal_test_" + randomUUID(), serverSelectionTimeoutMS: 5000 });
  process.env.JWT_SECRET = randomUUID();
  admin = jwt.sign({ role: "admin" }, process.env.JWT_SECRET);
  member = jwt.sign({ role: "member" }, process.env.JWT_SECRET);
  await new Promise((resolve) => { server = app.listen(0, "127.0.0.1", resolve); });
  url = "http://127.0.0.1:" + server.address().port + "/api/";
});

after(async () => {
  server?.close();
  if (mongoose.connection.name?.startsWith("removal_test_")) await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
});

async function request(path, method = "GET", body, status = 200, token = admin) {
  const response = await fetch(url + path, {
    method,
    headers: { "Content-Type": "application/json", ...(token && { Authorization: "Bearer " + token }) },
    body: JSON.stringify(body),
  });
  const data = await response.json();
  assert.equal(response.status, status, method + " " + path + ": " + JSON.stringify(data));
  return data;
}

async function child(firstName, group = ministry) {
  const data = await request(group, "POST", { firstName, lastName: "Test", ministry: group }, 201);
  return data.child._id;
}

function registration(name, children, group = ministry) {
  return {
    guardianFirstName: name, guardianLastName: "Test", phone: "000",
    email: "test@example.com", ministry: group, children,
  };
}

async function family(name, children, group = ministry) {
  const data = await request(group + "/household", "POST", registration(name, children, group), 201);
  return data._id;
}

// Simulate old records directly. New registrations must never create these links.
async function legacyFamily(name, children) {
  const household = await mongoose.model("HouseHold").create(registration(name, children));
  return String(household._id);
}

async function households() {
  return (await request("youth/household?ministry=youth")).households;
}

test("edits and removals require an authenticated admin and validate IDs", async () => {
  for (const path of ["youth/invalid", "sundayschool/invalid", "household/invalid"]) {
    for (const method of ["PUT", "DELETE"]) {
      await request(path, method, undefined, 401, null);
      await request(path, method, undefined, 403, member);
      await request(path, method, undefined, 400);
    }
  }
});

test("admins can register a sibling without changing existing family details", async () => {
  const sibling = await child("Older");
  const id = await family("Add", [sibling]);
  await request("household/" + id, "PUT", { ministry, secondaryGuardianPhone: "123" });
  const path = "youth/household/" + id + "/children";
  const details = { firstName: " Younger ", lastName: " Test ", age: 12, cell: "Year 7" };
  await request(path, "POST", details, 401, null);
  await request(path, "POST", details, 403, member);
  for (const invalid of [{ firstName: " " }, { age: -1 }, { age: 1.2 }, { cell: "Flame [Y5]" }, { childId: "invalid" }]) {
    await request(path, "POST", { ...details, ...invalid }, 400);
  }
  const added = await request(path, "POST", { ...details, signedIn: true, phone: "changed" }, 201);
  const record = (await request("youth/" + added.child._id)).child;
  assert.equal(record.firstName, "Younger");
  assert.equal(record.age, 12);
  assert.equal(record.cell, "Year 7");
  assert.equal(record.signedIn, false);
  const updated = (await households()).find(h => h._id === id);
  assert.equal(updated.phone, "000");
  assert.equal(updated.secondaryGuardianPhone, "123");
  assert.deepEqual(updated.children.map(c => c._id), [sibling, record._id]);
});

test("neither Manage roster nor registration can add a child to a second household", async () => {
  const childId = await child("Linked");
  const original = await family("Source", [childId]);
  const other = await family("Destination", []);
  const path = "youth/household/" + other + "/children";
  const count = (await request("youth")).children.length;
  await request(path, "POST", { childId }, 400);
  const details = { firstName: "Linked", lastName: "Test", age: 12, cell: "Year 7" };
  await request(path, "POST", { ...details, childId }, 400);
  await request(path, "POST", { ...details, _id: childId }, 400);
  assert.equal((await request("youth")).children.length, count);
  for (const name of ["Destination", "Third"]) {
    await request("youth/household", "POST", registration(name, [childId]), 409);
  }
  const groups = await households();
  assert.deepEqual(groups.find(h => h._id === original).children.map(c => c._id), [childId]);
  assert.deepEqual(groups.find(h => h._id === other).children, []);
  assert.ok(!groups.some(h => h.guardianFirstName === "Third"));
});

test("registration allows new siblings in the same household and rejects archived or cross-ministry IDs", async () => {
  const first = await child("One"), second = await child("Two");
  const home = await family("Same", [first]);
  const update = registration("Same", [first, second, second]);
  await request("youth/household", "POST", update);
  const familyRecord = (await households()).find(h => h._id === home);
  assert.deepEqual(familyRecord.children.map(c => c._id), [first, second]);
  await request("youth/" + first, "DELETE");
  await request("youth/household", "POST", registration("Another", [first]), 400);
  const school = await child("School", "sundayschool");
  await request("youth/household", "POST", registration("Another", [school]), 400);
});

test("simultaneous registrations cannot assign one child to two households", async () => {
  const id = await child("Concurrent");
  const results = await Promise.all(["Left", "Right"].map(name =>
    fetch(url + "youth/household", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(registration(name, [id])),
    })
  ));
  assert.deepEqual(results.map(r => r.status).sort(), [201, 409]);
  assert.equal((await households()).filter(h => h.children.some(c => c._id === id)).length, 1);
});

test("adding a child respects the household ministry and cannot create an orphan for an archived family", async () => {
  const group = "sundayschool";
  const id = await family("SchoolAdd", [], group);
  const path = group + "/household/" + id + "/children";
  const details = { firstName: "Sam", lastName: "Test", age: 6, cell: "Little Candle [Y1-Y2]" };
  await request(path, "POST", { childId: await child("OtherMinistry") }, 400);
  await request("youth/household/" + id + "/children", "POST", { ...details, cell: "Year 7" }, 404);
  const { child: added } = await request(path, "POST", details, 201);
  await request("household/" + id, "DELETE", { ministry: group, childIds: [added._id] });
  const count = (await request(group + "?ministry=" + group)).children.length;
  await request(path, "POST", details, 404);
  assert.equal((await request(group + "?ministry=" + group)).children.length, count);
});

test("child edits persist across views without changing active attendance or ministry", async () => {
  const id = await child("Before");
  const home = await family("Guardian", [id]);
  const path = "youth/" + id;
  await request("log/signin", "POST", { childId: id }, 201);
  await request("sundayschool/" + id, "PUT", { firstName: "Other" }, 404);
  for (const changes of [{ firstName: " " }, { age: -1 }, { age: 1.5 }, { cell: "Flame [Y5]" }]) {
    await request(path, "PUT", changes, 400);
  }
  await request(path, "PUT", {
    firstName: " After ", age: 13, cell: "Year 9", oneTime: true, signedIn: false,
    ministry: "sundayschool", records: [], archivedAt: new Date(),
  });
  const updated = (await request(path)).child;
  assert.equal(updated.firstName, "After");
  assert.equal(updated.lastName, "Test");
  assert.equal(updated.age, 13);
  assert.equal(updated.cell, "Year 9");
  assert.equal(updated.oneTime, true);
  assert.equal(updated.ministry, "youth");
  assert.equal(updated.signedIn, true);
  assert.equal(updated.records.length, 1);
  assert.equal((await households()).find(h => h._id === home).children[0].firstName, "After");
  await request("log/signout", "PUT", { childId: id });
  await request(path, "DELETE");
  await request(path, "PUT", { firstName: "Archived" }, 404);
});

test("Sunday School household edits preserve children and can clear secondary details", async () => {
  const group = "sundayschool";
  const id = await child("School", group);
  const home = await family("Parent", [id], group);
  const path = "household/" + home;
  await request(group + "/" + id, "PUT", { cell: "Flame [Y5]" });
  await request(path, "PUT", { ministry, phone: "123" }, 404);
  for (const changes of [{ phone: " " }, { email: "invalid" }, { secondaryGuardianPhone: 12 }]) {
    await request(path, "PUT", { ministry: group, ...changes }, 400);
  }
  await request(path, "PUT", {
    ministry: group, guardianLastName: " Changed ", phone: "0123", email: "new@example.com",
    secondaryGuardianFirstName: "Second", secondaryGuardianPhone: "456", children: [await child("Other")],
  });
  await request(path, "PUT", { ministry: group, secondaryGuardianPhone: "" });
  const data = await request(group + "/household?ministry=" + group);
  const updated = data.households.find(h => h._id === home);
  assert.equal(updated.guardianLastName, "Changed");
  assert.equal(updated.phone, "0123");
  assert.equal(updated.email, "new@example.com");
  assert.equal(updated.secondaryGuardianFirstName, "Second");
  assert.equal(updated.secondaryGuardianPhone, "");
  assert.deepEqual(updated.children.map(c => c._id), [id]);
  assert.equal(updated.children[0].cell, "Flame [Y5]");
  await request(path, "DELETE", { ministry: group, childIds: [id] });
  await request(path, "PUT", { ministry: group, phone: "123" }, 404);
});

test("a child leaves every household, keeps attendance, and cannot sign back in", async () => {
  const id = await child("Single");
  const sibling = await child("Sibling");
  const first = await family("First", [id, sibling]);
  const second = await legacyFamily("Second", [id]);
  await request("sundayschool/" + id, "DELETE", undefined, 404);
  await request("log/signin", "POST", { childId: id }, 201);
  await request("youth/" + id, "DELETE", undefined, 409);
  await request("log/signout", "PUT", { childId: id });
  await request("youth/" + id, "DELETE");
  await request("youth/" + id, "DELETE", undefined, 404);
  await request("youth/" + id, "GET", undefined, 404);
  await request("log/signin", "POST", { childId: id }, 404);
  const groups = await households();
  assert.deepEqual(groups.find(h => h._id === first).children.map(c => c._id), [sibling]);
  assert.deepEqual(groups.find(h => h._id === second).children, []);
  assert.ok(!(await request("youth")).children.some(c => c._id === id));
  const history = await request("youth?ministry=youth&includeArchived=true");
  assert.ok(history.children.find(c => c._id === id).records[0].signOutTime);
  const restricted = await request("youth?includeArchived=true", "GET", undefined, 200, member);
  assert.ok(!restricted.children.some(c => c._id === id));
  await request("household/" + second, "DELETE", { ministry, childIds: [] });
});

test("family removal is all-or-nothing and preserves shared children", async () => {
  const a = await child("A"), b = await child("B"), shared = await child("Shared");
  const id = await family("Main", [a, b, shared]);
  const other = await legacyFamily("Other", [shared]);
  const path = "household/" + id;
  const body = { ministry, childIds: [a, b] };
  await request(path, "DELETE", { ...body, ministry: "sundayschool" }, 404);
  await request(path, "DELETE", { ministry, childIds: [a] }, 409);
  await request(path, "DELETE", { ministry, childIds: [a, b, shared] }, 409);
  await request("log/signin", "POST", { childId: b }, 201);
  await request(path, "DELETE", body, 409);
  assert.equal((await households()).find(h => h._id === id).children.length, 3);
  await request("log/signout", "PUT", { childId: b });
  await request(path, "DELETE", body);
  await request(path, "DELETE", body, 404);
  const groups = await households();
  assert.ok(!groups.some(h => h._id === id));
  assert.equal(groups.find(h => h._id === other).children[0]._id, shared);
  await request("youth/" + shared);
  for (const removed of [a, b]) await request("youth/" + removed, "GET", undefined, 404);
  assert.notEqual(await family("Main", [await child("New")]), id);
});

test("Sunday School families can be removed independently", async () => {
  const group = "sundayschool";
  const id = await child("Sunday", group);
  const home = await family("Sunday", [id], group);
  await request("household/" + home, "DELETE", { ministry: group, childIds: [id] });
  await request(group + "/" + id, "GET", undefined, 404);
});

test("a shared child is retained until the last family is removed", async () => {
  const id = await child("Both");
  const first = await family("East", [id]);
  const second = await legacyFamily("West", [id]);
  await request("log/signin", "POST", { childId: id }, 201);
  await request("household/" + first, "DELETE", { ministry, childIds: [] });
  assert.equal((await request("youth/" + id)).child.signedIn, true);
  await request("log/signout", "PUT", { childId: id });
  await request("household/" + second, "DELETE", { ministry, childIds: [] }, 409);
  await request("household/" + second, "DELETE", { ministry, childIds: [id] });
  await request("youth/" + id, "GET", undefined, 404);
  const history = await request("youth?ministry=youth&includeArchived=true");
  assert.ok(history.children.find(c => c._id === id).records[0].signOutTime);
});
