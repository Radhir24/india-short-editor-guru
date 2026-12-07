import { migrate, get } from "./db";
import { seedPlans, seedSettings } from "./seed";

migrate();
seedPlans();
seedSettings();
const plans = get<{ n: number }>("SELECT COUNT(*) AS n FROM plans");
console.log(`[migrate] applied. plans: ${plans?.n ?? 0}`);
