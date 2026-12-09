import { msg } from "@/lib/i18n/config";
import { getT } from "@/lib/i18n/server";
import type { Metadata } from "next";
import Header from "@/components/Header";
import Footer from "@/components/Footer";
import SupportFaq from "@/components/SupportFaq";
import ContactForm from "@/components/ContactForm";

export function generateMetadata(): Metadata {
  const t = getT();
  return {
  title: t("Kontakt och support"),
  description: t("Vanliga frågor, och ett sätt att nå oss direkt."),
  };
}

export default function SupportPage() {
  const t = getT();
  return (
    <div>
      <Header active="/kontakt" />

      <section className="bg-surface">
        <div className="max-w-5xl mx-auto px-6 md:px-12 py-14 md:py-16 grid md:grid-cols-[1.2fr_1fr] gap-12">
          <div>
            <div className="text-[12.5px] text-ink-dim uppercase tracking-wide mb-2">
              {t("Vanliga frågor")}
            </div>
            <h1 className="text-[28px] font-medium mb-5">
              {t("Kontakt och support")}
            </h1>
            <SupportFaq />
          </div>

          <div className="flex flex-col gap-5">
            <div className="bg-ink rounded-2xl p-7 text-white">
              <div className="font-serif italic text-[19px] text-accent mb-2.5">
                {t("Hittar du inte svaret?")}
              </div>
              <p className="text-[13.5px] text-[#C9C7C2] leading-relaxed mb-4">
                {t("Mejla oss, vi svarar vanligtvis inom 24 timmar på vardagar.")}
              </p>
              <a
                href="mailto:hej@cskb.se"
                className="inline-flex items-center gap-2 bg-accent text-accent-ink font-bold text-[13.5px] px-4.5 py-2.5 rounded-lg"
              >
                hej@cskb.se
              </a>
              <p className="text-[12px] text-[#9E9C97] leading-relaxed mt-3.5">
                {t("Det är mejladressen till CS Kommunikationsbyrå AB, som äger och driver YourCoSite.")}
              </p>
            </div>

            <div className="bg-bg border border-line rounded-2xl p-6 text-[13.5px] leading-relaxed">
              <div className="font-semibold mb-2">{t("Företagsuppgifter")}</div>
              <p className="text-ink-dim mb-2.5">{t("YourCoSite ägs och drivs av CS Kommunikationsbyrå AB.")}</p>
              <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
                <dt className="text-ink-dim">{t("Organisationsnummer")}</dt>
                <dd>5592612120</dd>
                <dt className="text-ink-dim">{t("Adress")}</dt>
                <dd>Rördromsvägen 3, 591 74 Borensberg</dd>
                <dt className="text-ink-dim">{t("Telefon")}</dt>
                <dd>073-150 24 17</dd>
                <dt className="text-ink-dim">{t("E-post")}</dt>
                <dd>hej@cskb.se</dd>
              </dl>
            </div>

            <ContactForm />
          </div>
        </div>
      </section>

      <Footer />
    </div>
  );
}
