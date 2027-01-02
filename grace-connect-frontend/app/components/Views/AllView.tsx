"use client";

import YouthCard from "../YouthCard";
import { RosterActions, Youth } from "../../models";

export default function AllView({
  filteredYouths,
  ...actions
}: RosterActions & { filteredYouths: Youth[] }) {
  if (!filteredYouths.length) {
    return <p className="text-center text-gray-400">No matching children found.</p>;
  }

  return (
    <div className="grid gap-2">
      {filteredYouths.map((youth) => (
        <YouthCard key={youth._id} youth={youth} {...actions} />
      ))}
    </div>
  );
}
