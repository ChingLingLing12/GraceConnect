"use client";

import { useState } from "react";
import { Card, CardBody, CardHeader } from "@heroui/react";
import RosterButtons from "../RosterButtons";
import { HouseHold, RosterActions, Youth } from "../../models";
import AllView from "./AllView";

type Props = RosterActions & {
  groupedByHouseHold: { houseHold: HouseHold; youths: Youth[] }[];
  onManageFamily?: (action: "add" | "edit" | "remove", family: HouseHold) => void;
};

export default function HouseHoldView({ groupedByHouseHold, onManageFamily, ...actions }: Props) {
  const [showDetails, setShowDetails] = useState<string | null>(null);

  if (!groupedByHouseHold.length) {
    return <p className="text-center text-gray-400">No matching families found.</p>;
  }

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-8 items-start">
      {groupedByHouseHold.map(({ houseHold, youths }) => {
        const expanded = showDetails === houseHold._id;
        const guardian = `${houseHold.guardianFirstName} ${houseHold.guardianLastName}`;
        const secondary = [houseHold.secondaryGuardianFirstName, houseHold.secondaryGuardianLastName]
          .filter(Boolean).join(" ");

        return (
          <Card key={houseHold._id} className="bg-zinc-900 border border-zinc-700 rounded-2xl shadow-md">
            <CardHeader className="flex flex-wrap justify-between gap-2 text-white border-b border-zinc-700 px-4 py-3">
              <button
                type="button"
                className="text-left text-lg font-semibold flex-1"
                aria-expanded={expanded}
                onClick={() => setShowDetails(expanded ? null : houseHold._id)}
              >
                {houseHold.guardianLastName} Family ({houseHold.guardianFirstName}) {expanded ? "▴" : "▾"}
              </button>
              {onManageFamily && (
                <RosterButtons
                  label={`household of ${guardian}`}
                  onAddChild={() => onManageFamily("add", houseHold)}
                  onEdit={() => onManageFamily("edit", houseHold)}
                  onRemove={() => onManageFamily("remove", houseHold)}
                />
              )}
            </CardHeader>

            {expanded && (
              <div className="px-6 py-3 text-sm text-gray-200 border-b border-zinc-700 space-y-2 break-words">
                <div>
                  <p className="font-semibold text-white">Primary Guardian</p>
                  <p>{guardian}</p>
                  <p><strong>Phone:</strong> {houseHold.phone}</p>
                  <p><strong>Email:</strong> {houseHold.email}</p>
                </div>
                {(secondary || houseHold.secondaryGuardianPhone) && (
                  <div className="pt-2 border-t border-zinc-700">
                    <p className="font-semibold text-white">Secondary Guardian</p>
                    <p>{secondary}</p>
                    {houseHold.secondaryGuardianPhone && (
                      <p><strong>Phone:</strong> {houseHold.secondaryGuardianPhone}</p>
                    )}
                  </div>
                )}
              </div>
            )}
            <CardBody className="p-4 max-h-[500px] overflow-y-auto">
              {youths.length ? (
                <AllView filteredYouths={youths} {...actions} />
              ) : (
                <p className="text-sm text-gray-400 text-center">No children in this family.</p>
              )}
            </CardBody>
          </Card>
        );
      })}
    </div>
  );
}
