import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";

export interface NoteDialogItem {
  title: string;
  subtitle?: string;
  note: string;
}

interface NoteDialogProps {
  item: NoteDialogItem | null;
  onOpenChange: (open: boolean) => void;
}

export function NoteDialog({ item, onOpenChange }: NoteDialogProps) {
  return (
    <Dialog open={!!item} onOpenChange={onOpenChange}>
      <DialogContent className="border border-dust/30 bg-velvet w-[calc(100vw-2rem)] max-w-md max-h-[85vh] flex flex-col">
        <DialogHeader className="text-left pr-6">
          <DialogTitle className="text-card-title text-paper leading-snug">
            {item?.title}
          </DialogTitle>
          {item?.subtitle && (
            <DialogDescription className="text-caption text-dust text-xs">
              {item.subtitle}
            </DialogDescription>
          )}
        </DialogHeader>

        <div className="mt-1 max-h-[60vh] overflow-y-auto pr-1">
          <p className="text-sm text-paper/90 italic leading-relaxed whitespace-pre-line break-words">
            &ldquo;{item?.note}&rdquo;
          </p>
        </div>
      </DialogContent>
    </Dialog>
  );
}
