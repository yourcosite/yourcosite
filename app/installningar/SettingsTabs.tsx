"use client";

import { useT } from "@/components/I18nProvider";
import { msg, type Locale } from "@/lib/i18n/config";
import { useState } from "react";
import AccountTab from "./AccountTab";
import NotificationsTab from "./NotificationsTab";
import LanguageTab from "./LanguageTab";
import PasswordTab from "./PasswordTab";
import TwoFactorTab from "./TwoFactorTab";
import DeleteAccountTab from "./DeleteAccountTab";
import MembersTab, { type Membership } from "./MembersTab";
import NewPin, { useNewPin } from "@/components/NewPin";

type Tab = "konto" | "anvandare" | "sprak" | "losenord" | "tvafaktor" | "notiser" | "radera";

const TABS: { id: Tab; label: string; danger?: boolean }[] = [
  { id: "konto", label: msg("Konto") },
  { id: "anvandare", label: msg("Användare") },
  { id: "sprak", label: msg("Språk") },
  { id: "losenord", label: msg("Lösenord") },
  { id: "tvafaktor", label: msg("Tvåstegsverifiering") },
  { id: "notiser", label: msg("Notiser") },
  { id: "radera", label: msg("Ta bort konto"), danger: true },
];

// Sidomenyns flikar var tidigare statiska <a>-taggar utan href/onClick —
// bara "Konto" gick faktiskt att se, de andra tre gjorde ingenting alls.
// Nu en riktig klient-sida flik-växlare, samma sida (inga separata routes
// behövs, ingen av flikarna är tung nog att motivera det).
export default function SettingsTabs({
  fullName,
  email,
  phone,
  companyName,
  orgNumber,
  country,
  extras,
  addressStreet,
  addressPostalCode,
  addressCity,
  billingEmail,
  language,
  notifyChangesPublished,
  notifyBilling,
  notifyTips,
  siteCount,
  memberships,
  accountCreatedAt,
}: {
  fullName: string;
  email: string;
  phone: string;
  companyName: string;
  orgNumber: string;
  country: string;
  extras: Record<string, string>;
  addressStreet: string;
  addressPostalCode: string;
  addressCity: string;
  billingEmail: string;
  language: Locale;
  notifyChangesPublished: boolean;
  notifyBilling: boolean;
  notifyTips: boolean;
  siteCount: number;
  memberships: Membership[];
  accountCreatedAt: string | null;
}) {
  const t = useT();
  const [active, setActive] = useState<Tab>("konto");
  const usersPin = useNewPin("users-2026-11", accountCreatedAt);

  return (
    <>
      <div className="md:w-[170px] flex-shrink-0 flex md:flex-col gap-1 overflow-x-auto">
        {TABS.map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => { setActive(tab.id); if (tab.id === "anvandare") usersPin.dismiss(); }}
            className={`relative text-left px-3 py-2 rounded-lg text-[13.5px] font-semibold whitespace-nowrap ${tab.danger ? "md:mt-3.5" : ""} ${
              active === tab.id
                ? tab.danger
                  ? "bg-warm/10 text-warm"
                  : "bg-accent-soft text-ink"
                : tab.danger
                ? "text-warm"
                : "text-ink-dim"
            }`}
          >
            {t(tab.label)}
            {tab.id === "anvandare" && <NewPin id="users-2026-11" show={usersPin.show} onDismiss={usersPin.dismiss} />}
          </button>
        ))}
      </div>

      {active === "konto" && (
        <AccountTab
          fullName={fullName}
          email={email}
          phone={phone}
          companyName={companyName}
          orgNumber={orgNumber}
          country={country}
          extras={extras}
          addressStreet={addressStreet}
          addressPostalCode={addressPostalCode}
          addressCity={addressCity}
          billingEmail={billingEmail}
        />
      )}
      {active === "anvandare" && <MembersTab memberships={memberships} />}
      {active === "sprak" && <LanguageTab />}
      {active === "losenord" && <PasswordTab />}
      {active === "tvafaktor" && <TwoFactorTab />}
      {active === "notiser" && (
        <NotificationsTab
          notifyChangesPublished={notifyChangesPublished}
          notifyBilling={notifyBilling}
          notifyTips={notifyTips}
        />
      )}
      {active === "radera" && <DeleteAccountTab siteCount={siteCount} />}
    </>
  );
}
