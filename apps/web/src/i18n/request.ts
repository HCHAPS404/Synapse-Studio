// next-intl request configuration (no locale in the URL). English is the default and,
// for now, the only locale served; `es` is ready in messages/es.json for the language
// switch (G1). A fixed locale keeps the IDE and the lab statically rendered, which the
// offline PWA needs.
import { getRequestConfig } from "next-intl/server";

export const DEFAULT_LOCALE = "en";

export default getRequestConfig(async () => {
  const locale = DEFAULT_LOCALE;
  return {
    locale,
    messages: (await import(`../../messages/${locale}.json`)).default,
  };
});
