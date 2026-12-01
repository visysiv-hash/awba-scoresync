import { useState } from "react";
import { FileDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import SchedulePdfDialog from "@/components/schedule/SchedulePdfDialog";

// The draw is saved before the PDF is built, so the file always matches what the app
// has stored — an unsaved pairing can never end up on a sheet.
export default function SchedulePdfExport({ record, date, dateLabel, ratings, onBeforeExport }) {
  const [data, setData] = useState(null);
  const [busy, setBusy] = useState(false);

  const open = async () => {
    if (!record || busy) return;
    setBusy(true);
    try {
      const saved = onBeforeExport ? await onBeforeExport() : true;
      if (saved) setData({ record, ratings, dateLabel, fileName: `AWBA_Schedule_${date}.pdf` });
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <Button size="sm" variant="secondary" disabled={!record || busy} onClick={open}>
        <FileDown className="mr-1 h-3.5 w-3.5" /> PDF
      </Button>
      <SchedulePdfDialog data={data} onClose={() => setData(null)} />
    </>
  );
}