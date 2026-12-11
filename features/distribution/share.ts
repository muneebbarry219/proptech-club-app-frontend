import { Linking, Platform, Share } from "react-native";
import { unitsToCsv } from "./csv";
import { notify } from "./ui";
import { money, planSummary } from "./format";
import type { Collateral, Project, Unit } from "./types";

/** Shares text through the OS share sheet (WhatsApp, email, Files…); on web, copies it. */
export async function shareText(title: string, text: string) {
  try {
    if (Platform.OS === "web") {
      const clipboard = (globalThis as any).navigator?.clipboard;
      if (clipboard?.writeText) {
        await clipboard.writeText(text);
        notify("Copied", `${title} copied to the clipboard.`);
        return;
      }
    }
    await Share.share({ title, message: text });
  } catch (error) {
    notify("Could not share", String(error));
  }
}

export function sharePriceList(project: Project, units: Unit[]) {
  const available = units.filter((u) => u.status === "available");
  return shareText(`${project.name} — price list (${project.currency})`, unitsToCsv(available));
}

export function sharePaymentPlans(project: Project) {
  const lines = [
    `${project.name} — payment plans`,
    `${project.district}, ${project.city}, ${project.country} · Handover ${project.handover}`,
    "",
    ...project.paymentPlans.map((p) => `• ${p.name}: ${planSummary(p)}`),
    "",
    `All prices in ${project.currency}.`,
  ];
  return shareText(`${project.name} — payment plans`, lines.join("\n"));
}

export function shareUnitSheet(project: Project, unit: Unit) {
  const lines = [
    `${project.name} — ${unit.code}`,
    `${unit.unitType} · ${unit.areaSqm} m² · ${unit.tower}, floor ${unit.floor} · ${unit.view}`,
    `Price: ${money(unit.priceUsd, project.currency)}`,
    "",
    "Payment plans:",
    ...project.paymentPlans.map((p) => `• ${p.name}: ${planSummary(p)}`),
    "",
    `Handover ${project.handover}. Subject to availability.`,
  ];
  return shareText(`${project.name} ${unit.code}`, lines.join("\n"));
}

export async function openCollateral(item: Collateral) {
  try {
    await Linking.openURL(item.url);
  } catch {
    notify("Could not open link", item.url);
  }
}
