import { useEffect, useMemo, useState } from "react";
import { getTitlePrices } from "../api/titlePrices.js";
import "./TitlePrices.css";

const OFFER_TYPES = [
  { type: "sub", label: "Subscriptions" },
  { type: "rent", label: "Rent" },
  { type: "buy", label: "Buy" }
];

function hasKnownPrice(option) {
  return option?.priceStatus === "known" &&
    option.price !== null &&
    option.price !== undefined &&
    Number.isFinite(Number(option.price)) &&
    Number(option.price) >= 0;
}

function displayPrice(option) {
  const currency = option.currency || "USD";
  try {
    return new Intl.NumberFormat("en-US", {
      style: "currency",
      currency
    }).format(Number(option.price));
  } catch {
    return `${Number(option.price).toFixed(2)} ${currency}`;
  }
}

function optionIdentity(option) {
  return JSON.stringify([
    option.type, option.priceSource,
    option.sgServiceId ?? option.wmSourceId ?? null,
    option.planName ?? null, option.billingInterval ?? null,
    option.format ?? null, option.price, option.webUrl ?? null
  ]);
}

function buildVisibleProviders(providers) {
  const combined = new Map();

  for (const provider of providers ?? []) {
    // Only offers with a real numeric price are presented to visitors.
    const priced = (provider.options ?? []).filter(hasKnownPrice);
    if (priced.length === 0) continue;

    // Collapse aliases such as "Netflix" and "Netflix Standard with Ads"
    // when every offer maps to the same SG service. Keep mixed bundles and
    // rental/purchase storefronts as their own provider cards.
    const sgIds = new Set(priced.map(option => option.sgServiceId));
    const oneSgService = priced.every(option =>
      option.type === "sub" && option.priceSource === "SG" &&
      option.sgServiceId !== null && option.sgServiceId !== undefined
    ) && sgIds.size === 1;

    const key = oneSgService
      ? `sg:${[...sgIds][0]}`
      : `tmdb:${provider.tmdbProviderId}`;

    if (!combined.has(key)) {
      combined.set(key, {
        key,
        providerName: oneSgService
          ? (priced[0].serviceName || provider.providerName)
          : provider.providerName,
        logoUrl: provider.logoUrl ?? null,
        options: [],
        seen: new Set()
      });
    }

    const group = combined.get(key);
    if (!group.logoUrl && provider.logoUrl) group.logoUrl = provider.logoUrl;

    for (const option of priced) {
      const signature = optionIdentity(option);
      if (!group.seen.has(signature)) {
        group.seen.add(signature);
        group.options.push(option);
      }
    }
  }

  return [...combined.values()].map(({ seen, ...group }) => ({
    ...group,
    options: group.options.sort((a, b) =>
      OFFER_TYPES.findIndex(t => t.type === a.type) -
      OFFER_TYPES.findIndex(t => t.type === b.type) ||
      Number(a.price) - Number(b.price)
    )
  }));
}

function ProviderLogo({ name, logoUrl }) {
  const [broken, setBroken] = useState(false);

  useEffect(() => setBroken(false), [logoUrl]);

  return (
    <span className="title-prices__logo-box">
      {logoUrl && !broken ? (
        <img
          className="title-prices__logo"
          src={logoUrl}
          alt={`${name} logo`}
          loading="lazy"
          width="56"
          height="56"
          onError={() => setBroken(true)}
        />
      ) : (
        <span className="title-prices__logo-fallback" aria-hidden="true">
          {name?.charAt(0)?.toUpperCase() || "?"}
        </span>
      )}
    </span>
  );
}

function PriceOption({ option }) {
  const details = [option.planName, option.format].filter(Boolean).join(" · ");
  const interval = option.billingInterval === "month"
    ? "/mo"
    : option.billingInterval === "year" ? "/yr" : "";
  const link = typeof option.webUrl === "string" &&
    /^https:\/\//i.test(option.webUrl) ? option.webUrl : null;

  return (
    <li className="title-prices__option">
      <span className="title-prices__option-details">
        <span>{details || (option.type === "sub" ? "Subscription" : "Digital")}</span>
        {option.priceScope === "unspecified_tv_unit" && (
          <span className="title-prices__scope">TV unit; scope unconfirmed</span>
        )}
      </span>
      <span className="title-prices__option-right">
        {link ? (
          <a href={link} target="_blank" rel="noopener noreferrer"
             aria-label={`View ${option.type} offer for ${displayPrice(option)} at ${option.sourceName}`}>
            {displayPrice(option)}{interval}
          </a>
        ) : (
          <strong>{displayPrice(option)}{interval}</strong>
        )}
      </span>
    </li>
  );
}

export default function TitlePrices({ tmdbId, mediaType }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError(null);
    setData(null);

    getTitlePrices(tmdbId, mediaType, { signal: controller.signal })
      .then(result => {
        if (!controller.signal.aborted) setData(result);
      })
      .catch(err => {
        if (!controller.signal.aborted) setError(err.message);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });

    return () => controller.abort();
  }, [tmdbId, mediaType]);

  const providers = useMemo(
    () => buildVisibleProviders(data?.providers),
    [data]
  );

  return (
    <div className="title-prices">
      <h2 className="title-prices__heading">Where to watch</h2>
      {loading && <p className="title-prices__status" role="status">Loading prices…</p>}
      {!loading && error && <p className="title-prices__status" role="alert">{error}</p>}
      {!loading && !error && providers.length === 0 && (
        <p className="title-prices__status">No priced offers found for this title.</p>
      )}
      {!loading && !error && providers.length > 0 && (
        <div className="title-prices__grid">
          {providers.map(provider => (
            <article className="title-prices__card" key={provider.key}>
              <div className="title-prices__provider">
                <ProviderLogo name={provider.providerName} logoUrl={provider.logoUrl} />
                <h3>{provider.providerName}</h3>
              </div>
              {OFFER_TYPES.map(({ type, label }) => {
                const options = provider.options.filter(option => option.type === type);
                if (options.length === 0) return null;
                return (
                  <div className="title-prices__category" key={type}>
                    <h4>{label}</h4>
                    <ul className="title-prices__options">
                      {options.map(option => (
                        <PriceOption key={optionIdentity(option)} option={option} />
                      ))}
                    </ul>
                  </div>
                );
              })}
            </article>
          ))}
        </div>
      )}
      {!loading && !error && providers.some(provider =>
        provider.options.some(option => option.priceScope === "unspecified_tv_unit")
      ) && (
        <p className="title-prices__note">
          TV rental and purchase prices may refer to individual episodes or seasons,
          not the entire series. Check the retailer before purchasing.
        </p>
      )}
      <p className="title-prices__attribution">
        Provider logos and availability data from TMDB. Prices sourced from
        SubscriptionGauge and Watchmode.
      </p>
    </div>
  );
}
