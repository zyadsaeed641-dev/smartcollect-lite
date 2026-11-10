import { WorkspaceAccess } from "../../../src/components/workspace-access";
import { createRoot } from "react-dom/client";
import { CsvImporter } from "../../../src/components/csv-importer";

window.csvUiFixture = {
  clients: [], numbers: [], previewCalls: 0, writes: [], interruptOnce: false, delay: 80,
};
createRoot(document.getElementById("root")!).render(
  <main style={{ maxWidth: 1200, margin: "0 auto", padding: 20 }}>
    <div className="page-heading">
      <div>
        <div className="eyebrow">LESS ADMIN, MORE CLARITY</div>
        <h1>Import your invoices<span>.</span></h1>
        <p>Bring invoices from your spreadsheet into one clear workspace.</p>
      </div>
    </div>
    <WorkspaceAccess canWrite={true}><CsvImporter /></WorkspaceAccess>
  </main>,
);
