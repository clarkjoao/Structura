import i18n from "@/infrastructure/i18n/i18n";
import { setElementLocaleBundles } from "./element.registry";

/**
 * The app checks every registered element's labels against the locale bundles its i18n has
 * loaded. Imported by the app's boot, never by the viewer. Importing i18n (which awaits its
 * first bundles) also keeps registrations from evaluating before the bundles exist.
 */
const LOCALE_IDS = ["en", "pt-BR"] as const;

setElementLocaleBundles(() =>
  LOCALE_IDS.filter((id) => i18n.hasResourceBundle(id, "translation")).map(
    (id) => [id, i18n.getResourceBundle(id, "translation")] as const,
  ),
);
