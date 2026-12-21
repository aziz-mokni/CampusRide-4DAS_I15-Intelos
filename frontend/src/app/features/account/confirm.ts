import { ZardDialogService } from '@/shared/components/dialog';

/** Destructive yes/no confirmation. Resolves false on "Annuler"; Escape or backdrop leave it pending (nothing happens). */
export function confirmAction(dialog: ZardDialogService, title: string, description: string, okText: string): Promise<boolean> {
  return new Promise((resolve) =>
    dialog.create({
      zTitle: title,
      zDescription: description,
      zOkText: okText,
      zCancelText: 'Annuler',
      zOkDestructive: true,
      zOnOk: () => resolve(true),
      zOnCancel: () => resolve(false),
    }),
  );
}
