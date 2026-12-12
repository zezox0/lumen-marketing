import { useState } from 'react';
import { Download, FileSpreadsheet, FileText, FileType2 } from 'lucide-react';
import { Button, Menu } from '../ui';
import { download, errorMessage } from '../../lib/api';
import { useToast } from '../../context/ToastContext';
import { useAuth } from '../../context/AuthContext';
import { t as $t } from '../../i18n';


/**
 * Export dropdown. `url` is an endpoint accepting ?format=xlsx|csv|pdf.
 * formats defaults to xlsx + csv; pass ['pdf','xlsx','csv'] for reports.
 */
export function ExportMenu({ url, params, formats = ['xlsx', 'csv'], label = 'Export', size = 'md', variant = 'secondary', requirePermission = true }) {
  const { can, isClient } = useAuth();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  if (requirePermission && !isClient && !can('export_reports')) return null;
  const run = async (format) => {
    setBusy(true);
    try {
      await download(url, { ...params, format });
      toast.success($t("Export ready"), `Your ${format.toUpperCase()} file has been downloaded.`);
    } catch (err) {
      toast.error($t("Export failed"), errorMessage(err));
    } finally {
      setBusy(false);
    }
  };
  const meta = { xlsx: ['Excel (.xlsx)', FileSpreadsheet], csv: ['CSV (.csv)', FileType2], pdf: ['PDF report', FileText] };
  return (
    <Menu
      trigger={<Button variant={variant} size={size} icon={Download} loading={busy}>{label}</Button>}
      items={formats.map((f) => ({ label: meta[f][0], icon: meta[f][1], onClick: () => run(f) }))}
    />
  );
}
