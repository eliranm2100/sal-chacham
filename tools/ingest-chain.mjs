// שאיבה של רשת אחת (או כמה, מופרדות בפסיק), בתהליך נפרד משלה.
// נקרא מ-local-helper.mjs על המכונה החלשה בירושלים: תהליך נפרד לכל רשת מבטיח שהזיכרון
// משתחרר במלואו למערכת ההפעלה כשהרשת מסתיימת, ולא מצטבר מרשת לרשת באותו תהליך.
import { runIngest } from "../lib/ingest.mjs";

const names = process.argv.slice(2);
if (!names.length) { console.error("שימוש: node ingest-chain.mjs <שם רשת> [שם רשת...]"); process.exit(1); }
await runIngest({ only: names });
