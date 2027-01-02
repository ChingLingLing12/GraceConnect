"use client";

import { Card, CardBody, CardHeader } from "@heroui/react";
import AllView from "./AllView";
import { RosterActions, Youth } from "../../models";

type Props = RosterActions & {
  groupedByCell: { cell: string; youths: Youth[] }[];
};

export default function CellView({ groupedByCell, ...actions }: Props) {
  if (!groupedByCell.length) {
    return <p className="text-center text-gray-400">No matching children found.</p>;
  }

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
      {groupedByCell.map(({ cell, youths }) => (
        <Card key={cell} className="bg-zinc-900 border border-zinc-700 rounded-2xl shadow-md">
          <CardHeader className="text-lg font-semibold text-white border-b border-zinc-700 px-4 py-3">
            {cell}
          </CardHeader>
          <CardBody className="p-4 max-h-[500px] overflow-y-auto">
            <AllView filteredYouths={youths} {...actions} />
          </CardBody>
        </Card>
      ))}
    </div>
  );
}
