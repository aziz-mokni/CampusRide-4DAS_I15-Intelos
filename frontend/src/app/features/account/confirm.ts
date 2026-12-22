import { ZardDialogService } from '@/shared/components/dialog';

/**
 * Yes/no confirmation (destructive style by default). Resolves false on "Annuler"; Escape or backdrop leave it
 * pending (nothing happens).
 */
export function confirmAction(
  dialog: ZardDialogService,
  title: string,
  description: string,
  okText: string,
  destructive = true,
): Promise<boolean> {
  return new Promise((resolve) =>
    dialog.create({
      zTitle: title,
      zDescription: description,
      zOkText: okText,
      zCancelText: 'Annuler',
      zOkDestructive: destructive,
      zOnOk: () => resolve(true),
      zOnCancel: () => resolve(false),
    }),
  );
}
