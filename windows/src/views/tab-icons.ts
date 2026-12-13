// The little icon on each guide (tab) of the overview, drawn the way Bugio draws
// its bottom bar: a thin line glyph per pill, the name next to it on the open one.

import { svg } from "./dom";
import { ICONS } from "./icons";

const GRID = "M4.5 4.5h6v6h-6zM13.5 4.5h6v6h-6zM4.5 13.5h6v6h-6zM13.5 13.5h6v6h-6z";
const DROP = "M12 3.5c3.2 4 5.5 6.6 5.5 9.7a5.5 5.5 0 0 1-11 0c0-3.1 2.3-5.7 5.5-9.7z";
const ENVELOPE = "M4 6.5h16v11H4zM4.5 7.2 12 13l7.5-5.8";
const CHECKLIST = "M4 6.5l1.6 1.6L8.2 5M4 12.5l1.6 1.6 2.6-3.1M4 18.5l1.6 1.6 2.6-3.1M11.5 7h8.5M11.5 13h8.5M11.5 19h8.5";
const CALENDAR = "M5 5.5h14v14H5zM5 9.5h14M8.5 3.5v3M15.5 3.5v3";
const DOT = "M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8z";

/** An icon for a pill id; a plain dot in the pill's own colour for the ones without a glyph. */
export function tabIcon(id: string, color: string, size = 16): SVGSVGElement {
  if (id === "integration_panel") return svg(GRID, size, { stroke: 1.8 });
  if (id === "integration_wellness") return svg(DROP, size, { stroke: 1.8 });
  if (id === "integration_spotify" || id === "integration_yandex_music") return svg(ICONS.musicNote, size);
  if (id === "integration_tasks") return svg(CHECKLIST, size, { stroke: 1.8 });
  if (id === "integration_agenda") return svg(CALENDAR, size, { stroke: 1.8 });
  if (id === "integration_discord") return svg(ICONS.bubbleRound, size);
  if (id === "integration_mail") return svg(ENVELOPE, size, { stroke: 1.8 });
  if (id === "integration_whatsapp") return svg(ICONS.bubbleRound, size);
  if (id === "integration_claude" || id.startsWith("agent_")) return svg(ICONS.terminal, size, { stroke: 1.8 });
  return svg(DOT, size, { fill: color });
}
