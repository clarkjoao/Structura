import { useEffect, useState, type ReactNode } from "react";
import { I18nextProvider } from "react-i18next";
import { createViewerI18n, pageLocale, resolveViewerLocale } from "./viewerLocale";

/** Gives everything below it the viewer's own translator, in `locale` (the page's when none). */
export function ViewerI18nProvider({
  locale,
  children,
}: {
  locale?: string | undefined;
  children: ReactNode;
}) {
  const [instance] = useState(() => createViewerI18n(locale));
  const wanted = resolveViewerLocale(locale ?? pageLocale());
  useEffect(() => {
    if (instance.language !== wanted) void instance.changeLanguage(wanted);
  }, [instance, wanted]);
  return <I18nextProvider i18n={instance}>{children}</I18nextProvider>;
}
