import { Button } from "@heroui/react";

type Props = {
  label: string;
  onAddChild?: () => void;
  onEdit: () => void;
  onRemove: () => void;
};

export default function RosterButtons({ label, onAddChild, onEdit, onRemove }: Props) {
  return (
    <div className="flex shrink-0 gap-2">
      {onAddChild && (
        <Button
          isIconOnly
          aria-label={`Add child to ${label}`}
          title="Add child"
          className="bg-emerald-500/10 text-emerald-400 data-[hover=true]:bg-emerald-500/20"
          onPress={onAddChild}
        >
          <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none"
            stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <circle cx="9" cy="7" r="4" />
            <path d="M2 21v-2a5 5 0 0 1 5-5h4a5 5 0 0 1 5 5v2M19 7v6m-3-3h6" />
          </svg>
        </Button>
      )}
      <Button
        isIconOnly
        aria-label={`Edit ${label}`}
        title={`Edit ${label}`}
        className="bg-orange-500/10 text-orange-400 data-[hover=true]:bg-orange-500/20"
        onPress={onEdit}
      >
        <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none"
          stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M4 15.5 16.5 3a2.1 2.1 0 0 1 3 0L21 4.5a2.1 2.1 0 0 1 0 3L8.5 20 3 21z" />
          <path d="m14 5.5 4.5 4.5" />
        </svg>
      </Button>
      <Button
        isIconOnly
        aria-label={`Remove ${label}`}
        title={`Remove ${label}`}
        className="bg-red-500/10 text-red-400 data-[hover=true]:bg-red-500/20"
        onPress={onRemove}
      >
        <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none"
          stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M3 6h18M9 6V3h6v3M5 6l1 14a1 1 0 0 0 1 1h10a1 1 0 0 0 1-1l1-14M10 10v7m4-7v7" />
        </svg>
      </Button>
    </div>
  );
}
