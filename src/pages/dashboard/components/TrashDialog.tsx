import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { RotateCcw, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useDiagramStore, useTrashedDiagrams } from "@/features/diagram";
import { TRASH_RETENTION_MS } from "@/features/diagram/store/helpers/trash";
import { deletePreview } from "@/lib/diagram-preview/previewCache";

interface TrashDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

const RETENTION_DAYS = Math.round(TRASH_RETENTION_MS / (24 * 60 * 60 * 1000));

export function TrashDialog({ open, onOpenChange }: TrashDialogProps) {
  const { t, i18n } = useTranslation();
  const trashed = useTrashedDiagrams();
  const formatter = new Intl.DateTimeFormat(i18n.language, { dateStyle: "medium" });

  const restore = (id: string, name: string) => {
    if (useDiagramStore.getState().restoreDiagram(id)) {
      toast.success(t("trash.restored", { name }));
    }
  };

  const purge = (id: string) => {
    deletePreview(id);
    useDiagramStore.getState().purgeTrashedDiagram(id);
  };

  const empty = () => {
    for (const { diagram } of trashed) deletePreview(diagram.id);
    useDiagramStore.getState().emptyTrash();
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[80vh] max-w-lg flex-col">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Trash2 className="h-5 w-5" />
            {t("trash.title")}
          </DialogTitle>
          <DialogDescription>{t("trash.description", { days: RETENTION_DAYS })}</DialogDescription>
        </DialogHeader>

        {trashed.length === 0 ? (
          <p className="py-6 text-center text-sm text-muted-foreground">{t("trash.empty")}</p>
        ) : (
          <>
            <ul className="min-h-0 flex-1 divide-y overflow-y-auto">
              {trashed.map(({ diagram, deletedAt }) => (
                <li key={diagram.id} className="flex items-center gap-3 py-2">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">{diagram.name}</p>
                    <p className="text-xs text-muted-foreground">
                      {t("trash.deletedAt", { date: formatter.format(deletedAt) })}
                    </p>
                  </div>
                  <Button
                    variant="outline"
                    size="sm"
                    className="gap-1.5"
                    onClick={() => restore(diagram.id, diagram.name)}
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    {t("trash.restore")}
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    aria-label={t("trash.deleteForever")}
                    title={t("trash.deleteForever")}
                    onClick={() => purge(diagram.id)}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                </li>
              ))}
            </ul>
            <div className="flex justify-end pt-2">
              <Button variant="destructive" size="sm" onClick={empty}>
                {t("trash.emptyTrash")}
              </Button>
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
