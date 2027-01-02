"use client";

import { useEffect, useState } from "react";
import { Input, Button } from "@heroui/react";
import { HouseHold, RosterActions, Youth } from "../models";
import RosterDialog, { RosterForm } from "../components/RosterDialog";
import AllView from "../components/Views/AllView";
import CellView from "../components/Views/CellView";
import HouseHoldView from "../components/Views/HouseHoldView";
import RemovalDialog, { Removal } from "../components/RemovalDialog";
import { apiFetch } from "../context/api";
import { useAuth } from "../context/AuthContext";

type Props = {
  ministry: "youth" | "sundayschool" | null;
};

function belongsTo(family: HouseHold, youth: Youth) {
  return family.children.some((child) =>
    (typeof child === "string" ? child : child._id) === youth._id
  );
}

export default function Dashboard({ ministry }: Props) {
  const { isAdmin } = useAuth();
  const [searchTerm, setSearchTerm] = useState("");
  const [youths, setYouths] = useState<Youth[]>([]);
  const [households, setHouseholds] = useState<HouseHold[]>([]);
  const [manageMode, setManageMode] = useState(false);
  const [target, setTarget] = useState<Removal | RosterForm | null>(null);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [revision, setRevision] = useState(0);
  const [viewMode, setViewMode] = useState<"default" | "cell" | "houseHold">("default");
  const [filterMode, setFilterMode] = useState<"default" | "signedIn" | "signedOut">("default");
  const managing = isAdmin && manageMode;

  function refresh() {
    setLoading(true);
    setError("");
    setRevision((prev) => prev + 1);
  }

  useEffect(() => {
    if (!ministry) return;
    const controller = new AbortController();
    const { signal } = controller;
    const url = `/api/${ministry}`;

    Promise.all([
      apiFetch(`${url}?ministry=${ministry}`, { signal }),
      apiFetch(`${url}/household?ministry=${ministry}`, { signal }),
    ]).then(([roster, families]) => {
      if (signal.aborted) return;
      setYouths(roster.children.filter((child: Youth) => child.ministry === ministry));
      setHouseholds(families.households.filter((family: HouseHold) => family.ministry === ministry));
    }).catch((err) => {
      if (!signal.aborted) setError(err instanceof Error ? err.message : "Failed to load roster.");
    }).finally(() => {
      if (!signal.aborted) setLoading(false);
    });

    return () => controller.abort();
  }, [ministry, revision]);

  async function updateAttendance(youth: Youth, signIn: boolean) {
    try {
      await apiFetch(signIn ? "/api/log/signin" : "/api/log/signout", {
        method: signIn ? "POST" : "PUT",
        body: JSON.stringify({ childId: youth._id }),
      });
      setNotice("");
      refresh();
    } catch (err) {
      alert(err instanceof Error ? err.message : "Failed to update attendance.");
    }
  }

  function reviewFamily(family: HouseHold) {
    // Always review the full family, even when the current view is filtered.
    const members = youths.filter((child) => belongsTo(family, child));
    const shared = members.filter((child) =>
      households.some((other) => other._id !== family._id && belongsTo(other, child))
    );
    setTarget({ kind: "family", family, shared, removing: members.filter((child) => !shared.includes(child)) });
  }

  function handleSuccess(message: string) {
    if (target?.kind === "add" && searchTerm.trim()) {
      // A search for a sibling would otherwise hide the new child.
      setSearchTerm(`${target.family.guardianFirstName} ${target.family.guardianLastName}`);
    }
    setTarget(null);
    setNotice(message);
    refresh();
  }

  const actions: RosterActions = {
    onSignIn: (youth: Youth) => updateAttendance(youth, true),
    onSignOut: (youth: Youth) => updateAttendance(youth, false),
    onManage: managing ? (action, child) => {
      setTarget(action === "edit" ? { kind: "edit", record: child } : { kind: "child", child });
    } : undefined,
  };

  const term = searchTerm.trim().toLowerCase();
  const visibleYouths = youths.filter((child) => {
    if (child.ministry !== ministry || (!managing && child.oneTime && !child.signedIn)) return false;
    if (filterMode === "signedIn") return !child.signedIn;
    if (filterMode === "signedOut") return child.signedIn;
    return true;
  });
  const filteredYouths = visibleYouths.filter((child) =>
    `${child.firstName} ${child.lastName}`.toLowerCase().includes(term)
  );

  const groupedByCell = Array.from(new Set(filteredYouths.map((y) => y.cell || "Unassigned")))
    .map((cell) => ({
      cell,
      youths: filteredYouths.filter((y) => (y.cell || "Unassigned") === cell),
    }));

  const groupedByHouseHold = viewMode === "houseHold" ? households.flatMap((houseHold) => {
    const guardianMatch = `${houseHold.guardianFirstName} ${houseHold.guardianLastName}`
      .toLowerCase().includes(term);
    const children = (guardianMatch ? visibleYouths : filteredYouths)
      .filter((child) => belongsTo(houseHold, child));
    const showEmpty = managing && guardianMatch && filterMode === "default" && !houseHold.children.length;
    return children.length || showEmpty ? [{ houseHold, youths: children }] : [];
  }) : [];

  return (
    <main className="min-h-screen bg-gray-900 text-gray-100 flex flex-col items-center px-3 py-8 sm:p-12">
      <div className="w-full max-w-6xl mx-auto">
        <h3 className="text-2xl font-semibold mb-6 text-center">
          Grace Connect {ministry === "youth" ? "Youth" : "Sunday School"} Dashboard
        </h3>

        <div className="flex flex-wrap items-center gap-3 mb-4">
          <Input
            id="roster-search"
            aria-label="Search roster"
            placeholder={viewMode === "houseHold" ? "Search child or guardian..." : "Search child..."}
            value={searchTerm}
            onValueChange={setSearchTerm}
            className="min-w-48 flex-1"
            isClearable
            onClear={() => setSearchTerm("")}
          />
          {isAdmin && (
            <Button
              color={managing ? "primary" : "default"}
              aria-pressed={managing}
              onPress={() => {
                setManageMode(!managing);
                setNotice("");
                setFilterMode("default");
              }}
            >
              {managing ? "Done" : "Manage roster"}
            </Button>
          )}
        </div>
        {managing && (
          <p className="text-center text-sm text-gray-300 mb-4">
            {viewMode === "houseHold"
              ? "Use the green plus to add a child to a family."
              : "Edit or remove a child in any view. Choose Household to add a child or manage a family."}
          </p>
        )}

        <div className="flex flex-wrap justify-center gap-2 mb-4">
          {(["default", "cell", "houseHold"] as const).map((mode) => (
            <Button
              key={mode}
              aria-pressed={viewMode === mode}
              className={viewMode === mode ? "bg-blue-600 text-white" : "bg-gray-700 text-gray-100"}
              onPress={() => setViewMode(mode)}
            >
              {{ default: "Default", cell: "Cell", houseHold: "Household" }[mode]}
            </Button>
          ))}
        </div>

        {!managing && (
          <div className="flex flex-wrap justify-center gap-2 mb-4">
            {(["default", "signedIn", "signedOut"] as const).map((mode) => (
              <Button
                key={mode}
                aria-pressed={filterMode === mode}
                className={filterMode === mode ? "bg-blue-600 text-white" : "bg-gray-700 text-gray-100"}
                onPress={() => setFilterMode(mode)}
              >
                {{ default: "Default", signedIn: "Sign In", signedOut: "Sign Out" }[mode]}
              </Button>
            ))}
          </div>
        )}

        {notice && <p role="status" className="text-center text-green-300 mb-4">{notice}</p>}
        {loading ? (
          <p role="status" className="text-center">Loading roster…</p>
        ) : error ? (
          <div role="alert" className="text-center space-y-3">
            <p className="text-red-300">{error}</p>
            <Button onPress={refresh}>Try again</Button>
          </div>
        ) : viewMode === "default" ? (
          <AllView filteredYouths={filteredYouths} {...actions} />
        ) : viewMode === "cell" ? (
          <CellView groupedByCell={groupedByCell} {...actions} />
        ) : (
          <HouseHoldView
            groupedByHouseHold={groupedByHouseHold}
            onManageFamily={managing ? (action, family) => {
              if (action === "add") setTarget({ kind: "add", family });
              else if (action === "edit") setTarget({ kind: "edit", record: family });
              else reviewFamily(family);
            } : undefined}
            {...actions}
          />
        )}

        {managing && target && ministry && (
          target.kind === "edit" || target.kind === "add" ? (
            <RosterDialog
              ministry={ministry}
              target={target}
              onCancel={() => setTarget(null)}
              onSuccess={handleSuccess}
            />
          ) : (
            <RemovalDialog
              ministry={ministry}
              target={target}
              onCancel={() => setTarget(null)}
              onSuccess={handleSuccess}
            />
          )
        )}
      </div>
    </main>
  );
}
