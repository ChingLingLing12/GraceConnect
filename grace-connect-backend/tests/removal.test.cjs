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

async function family(name, children, group = ministry) {
  const data = await request(group + "/household", "POST", {
    guardianFirstName: name, guardianLastName: "Test", phone: "000",
    email: "test@example.com", ministry: group, children,
  }, 201);
  return data._id;
}

async function households() {
  return (await request("youth/household?ministry=youth")).households;
}

test("both removals require an authenticated admin and validate IDs", async () => {
  for (const path of ["youth/invalid", "sundayschool/invalid", "household/invalid"]) {
    await request(path, "DELETE", undefined, 401, null);
    await request(path, "DELETE", undefined, 403, member);
    await request(path, "DELETE", undefined, 400);
  }
});

test("a child leaves every household, keeps attendance, and cannot sign back in", async () => {
  const id = await child("Single");
  const sibling = await child("Sibling");
  const first = await family("First", [id, sibling]);
  const second = await family("Second", [id]);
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
  const other = await family("Other", [shared]);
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
  const second = await family("West", [id]);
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
