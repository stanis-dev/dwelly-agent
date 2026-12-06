import { BotIcon, ShieldAlertIcon, ShieldCheckIcon, WrenchIcon } from "lucide-react";
import type { StepLine } from "@/lib/step-lines";

const passTone = (failed: boolean) => (failed ? "text-destructive" : "text-green-600 dark:text-green-400");

export function stepLook(line: StepLine) {
    if (line.kind === "guard") {
        return { Icon: line.failed ? ShieldAlertIcon : ShieldCheckIcon, iconTone: passTone(line.failed), mono: false };
    }
    if (line.kind === "tool") {
        return { Icon: WrenchIcon, iconTone: passTone(line.failed), mono: true };
    }
    return { Icon: BotIcon, iconTone: line.failed ? "text-destructive" : "text-violet-600 dark:text-violet-400", mono: false };
}
