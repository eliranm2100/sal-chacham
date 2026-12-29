// בשרתים של גיטהאב: ממזג למסד את הרשתות שנשאבו מהמחשב הביתי, ואז שומר נקודה בהיסטוריית המחירים
// (אחרי המיזוג, כדי שההיסטוריה תכלול את כל הרשתות; ולפני שמירת המסד במטמון)
import { importLocal } from "./lib/local-chains.mjs";
import { snapshotHistory, snapshotChains } from "./lib/history.mjs";
import { openDb } from "./lib/db.mjs";

importLocal();
const db = openDb();
snapshotHistory(db);
snapshotChains(db);
db.close();
