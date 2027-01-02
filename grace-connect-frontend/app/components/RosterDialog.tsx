"use client";

import { useState, type FormEvent, type InputHTMLAttributes } from "react";
import { Button, Modal, ModalBody, ModalContent, ModalFooter, ModalHeader } from "@heroui/react";
import { HouseHold, Youth, YEAR_GROUPS_SUNDAY_SCHOOL, YEAR_GROUPS_YOUTH } from "../models";
import { apiFetch } from "../context/api";

export type RosterForm =
  | { kind: "edit"; record: Youth | HouseHold }
  | { kind: "add"; family: HouseHold };

type Props = {
  target: RosterForm;
  ministry: "youth" | "sundayschool";
  onCancel: () => void;
  onSuccess: (message: string) => void;
};

const fieldStyle = "mt-1.5 w-full rounded-lg border border-gray-600 bg-gray-900 px-3 py-2.5 text-base text-white focus:border-orange-400 focus:outline-none focus:ring-1 focus:ring-orange-400";

function Field({ label, ...props }: InputHTMLAttributes<HTMLInputElement> & { label: string }) {
  return (
    <label className="block min-w-0 text-sm text-gray-200">
      {label}
      <input {...props} className={fieldStyle} />
    </label>
  );
}

function HouseholdFields({ family }: { family: HouseHold }) {
  return (
    <>
      <fieldset>
        <legend className="mb-3 font-medium">Primary guardian</legend>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field required label="First name" name="guardianFirstName" defaultValue={family.guardianFirstName} />
          <Field required label="Last name" name="guardianLastName" defaultValue={family.guardianLastName} />
          <Field required label="Email" name="email" type="email" defaultValue={family.email} />
          <Field required label="Phone" name="phone" type="tel" defaultValue={family.phone} />
        </div>
      </fieldset>
      <fieldset className="mt-5">
        <legend className="mb-3 font-medium">Secondary guardian <span className="text-sm text-gray-400">(optional)</span></legend>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label="First name" name="secondaryGuardianFirstName" defaultValue={family.secondaryGuardianFirstName} />
          <Field label="Last name" name="secondaryGuardianLastName" defaultValue={family.secondaryGuardianLastName} />
          <Field label="Phone" name="secondaryGuardianPhone" type="tel" defaultValue={family.secondaryGuardianPhone} />
        </div>
      </fieldset>
    </>
  );
}

function ChildFields({ child, ministry }: { child?: Youth; ministry: Props["ministry"] }) {
  const groups = ministry === "youth" ? YEAR_GROUPS_YOUTH : YEAR_GROUPS_SUNDAY_SCHOOL;
  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
      <Field required label="First name" name="firstName" defaultValue={child?.firstName} />
      <Field required label="Last name" name="lastName" defaultValue={child?.lastName} />
      <Field label="Age" name="age" type="number" min={0} step={1} required={!child || child.age != null} defaultValue={child?.age} />
      <label className="block min-w-0 text-sm text-gray-200">
        Year group
        <select className={fieldStyle} name="cell" required={!child} defaultValue={child?.cell ?? ""}>
          {!child && <option disabled value="">Choose a year group</option>}
          {child && (!child.cell || !groups.includes(child.cell)) && (
            <option value={child.cell ?? ""}>{child.cell || "Unassigned"}</option>
          )}
          {groups.map((group) => <option key={group}>{group}</option>)}
        </select>
      </label>
      {child && <label className="flex items-start gap-3 text-sm sm:col-span-2">
        <input type="checkbox" className="mt-0.5 size-4 accent-orange-500" name="oneTime" defaultChecked={child.oneTime} />
        <span>One-time visitor
          <span className="block text-gray-400">Hidden from the regular roster after sign-out.</span>
        </span>
      </label>}
    </div>
  );
}

function AddChildFields({ family, ministry }: { family: HouseHold; ministry: Props["ministry"] }) {
  return (
    <div className="space-y-5">
      <p className="text-gray-200">
        {family.guardianFirstName} {family.guardianLastName}’s household
        <span className="block text-sm text-gray-400">{ministry === "youth" ? "Youth" : "Sunday School"}</span>
      </p>
      <ChildFields ministry={ministry} />
    </div>
  );
}

export default function RosterDialog({ target, ministry, onCancel, onSuccess }: Props) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const record = target.kind === "edit" ? target.record : null;
  const household = record && "children" in record;

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const data = new FormData(event.currentTarget);
    const changes: Record<string, string | number | boolean> = {};
    // Send only the fields this administrator changed.
    for (const [field, value] of data) {
      if (field === "oneTime") continue;
      const text = String(value).trim();
      if (record && text === String(Reflect.get(record, field) ?? "")) continue;
      changes[field] = field === "age" ? Number(text) : text;
    }
    if (record && !household && data.has("oneTime") !== Boolean(record.oneTime)) {
      changes.oneTime = data.has("oneTime");
    }
    if (!Object.keys(changes).length) {
      onCancel();
      return;
    }

    setPending(true);
    setError("");
    try {
      if (target.kind === "add") {
        const { family } = target;
        const { child } = await apiFetch(`/api/${ministry}/household/${family._id}/children`, {
          method: "POST",
          body: JSON.stringify(changes),
        });
        onSuccess(`Added ${child.firstName} ${child.lastName} to ${family.guardianFirstName} ${family.guardianLastName}’s household.`);
        return;
      }
      await apiFetch(`/api/${household ? "household" : ministry}/${target.record._id}`, {
        method: "PUT",
        body: JSON.stringify(household ? { ...changes, ministry } : changes),
      });
      onSuccess(household ? "Household details saved." : "Child details saved.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to save. Please try again.");
      setPending(false);
    }
  }

  return (
    <Modal
      isOpen
      size="xl"
      scrollBehavior="inside"
      className="bg-gray-800 text-white"
      onClose={onCancel}
      isDismissable={false}
      isKeyboardDismissDisabled={pending}
      hideCloseButton={pending}
    >
      <ModalContent>
        <ModalHeader className="border-b border-gray-700">
          {target.kind === "add" ? "Add child" : household ? "Edit household" : "Edit child"}
        </ModalHeader>
        <ModalBody className="py-5">
          <form id="edit-roster" onSubmit={save} autoComplete="off">
            <fieldset disabled={pending}>
              {target.kind === "add" ? (
                <AddChildFields family={target.family} ministry={ministry} />
              ) : "children" in target.record ? (
                <HouseholdFields family={target.record} />
              ) : (
                <ChildFields child={target.record} ministry={ministry} />
              )}
            </fieldset>
          </form>
        </ModalBody>
        {error && <p role="alert" className="px-6 pb-3 text-sm text-red-300">{error}</p>}
        <ModalFooter className="border-t border-gray-700">
          <Button type="button" className="bg-gray-700 text-white" isDisabled={pending} onPress={onCancel}>
            Cancel
          </Button>
          <Button type="submit" form="edit-roster"
            className={`font-semibold text-gray-950 ${target.kind === "add" ? "bg-emerald-400" : "bg-orange-400"}`}
            isLoading={pending} isDisabled={pending}>
            {target.kind === "add" ? "Add child" : "Save"}
          </Button>
        </ModalFooter>
      </ModalContent>
    </Modal>
  );
}
