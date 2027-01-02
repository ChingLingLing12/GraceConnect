"use client";

import { useState } from "react";
import { Button, Modal, ModalBody, ModalContent, ModalFooter, ModalHeader } from "@heroui/react";
import { HouseHold, Youth } from "../models";
import { apiFetch } from "../context/api";

export type Removal =
  | { kind: "child"; child: Youth }
  | { kind: "family"; family: HouseHold; removing: Youth[]; shared: Youth[] };

type Props = {
  target: Removal;
  ministry: "youth" | "sundayschool";
  onCancel: () => void;
  onSuccess: (message: string) => void;
};

function names(children: Youth[]) {
  return children.map((child) => `${child.firstName} ${child.lastName}`).join(", ");
}

export default function RemovalDialog({ target, ministry, onCancel, onSuccess }: Props) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const removing = target.kind === "child" ? [target.child] : target.removing;
  const signedIn = removing.filter((child) => child.signedIn);
  const label = target.kind === "child"
    ? names(removing)
    : `${target.family.guardianFirstName} ${target.family.guardianLastName}’s family`;
  const roster = ministry === "youth" ? "Youth" : "Sunday School";

  async function confirm() {
    if (pending || signedIn.length) return;
    setPending(true);
    setError("");
    try {
      if (target.kind === "child") {
        await apiFetch(`/api/${ministry}/${target.child._id}`, { method: "DELETE" });
      } else {
        await apiFetch(`/api/household/${target.family._id}`, {
          method: "DELETE",
          body: JSON.stringify({ ministry, childIds: removing.map((child) => child._id) }),
        });
      }
      onSuccess(`Removed ${label} from the ${roster} roster.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Removal failed. Please try again.");
      setPending(false);
    }
  }

  return (
    <Modal
      isOpen
      onClose={onCancel}
      isDismissable={!pending}
      isKeyboardDismissDisabled={pending}
      hideCloseButton={pending}
      scrollBehavior="inside"
      className="bg-gray-800 text-white"
    >
      <ModalContent>
        <ModalHeader>Remove {label}?</ModalHeader>
        <ModalBody>
          {target.kind === "child" ? (
            <p>This removes {label} from the {roster} roster and all linked families. The families will stay on the roster.</p>
          ) : (
            <>
              <p>This removes the family from the {roster} roster.</p>
              {removing.length > 0 && <p><strong>Children to remove</strong><br />{names(removing)}</p>}
              {target.shared.length > 0 && (
                <p><strong>Staying with another family</strong><br />{names(target.shared)}</p>
              )}
            </>
          )}
          <p className="text-sm text-gray-300">Past attendance will remain in Statistics.</p>
          {signedIn.length > 0 && (
            <p role="alert" className="text-amber-300">Select Cancel, then Done. Sign out {names(signedIn)} before removing them.</p>
          )}
          {error && <p role="alert" className="text-red-300">{error}</p>}
        </ModalBody>
        <ModalFooter>
          <Button autoFocus isDisabled={pending} onPress={onCancel}>Cancel</Button>
          <Button color="danger" isLoading={pending} isDisabled={pending || signedIn.length > 0} onPress={confirm}>
            Remove {target.kind}
          </Button>
        </ModalFooter>
      </ModalContent>
    </Modal>
  );
}
