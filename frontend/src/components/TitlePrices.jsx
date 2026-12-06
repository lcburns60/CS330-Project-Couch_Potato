import {Fragment, useEffect, useMemo, useState} from "react";

import {getTitlePrices} from "../api/titlePrices.js";

import "./TitlePrices.css";

const OFFER_TYPES = [
    {type: "sub", label: "Subscriptions"},
    {type: "rent", label: "Rent"},
    {type: "buy", label: "Buy"}
];

function hasKnownPrice(option) {
    return (
        option?.priceStatus === "known" &&
        option.price !== null &&
        option.price !== undefined &&
        Number.isFinite(Number(option.price)) &&
        Number(option.price) >= 0
    );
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
        option.type,
        option.priceSource,
        option.sgServiceId ?? option.wmSourceId ?? null,
        option.planName ?? null,
        option.billingInterval ?? null,
        option.format ?? null,
        option.price,
        option.webUrl ?? null
    ]);
}

function buildVisibleProviders(providers) {
    const combined = new Map();

    for (const provider of providers ?? []) {
        const priced = (provider.options ?? []).filter(hasKnownPrice);
        if (priced.length === 0) continue;

        // Collapse aliases such as Netflix and Netflix Standard with Ads when
        // they exclusively describe the same SG subscription service.
        const sgIds = new Set(priced.map((option) => option.sgServiceId));
        const oneSgService =
            priced.every(
                (option) =>
                    option.type === "sub" &&
                    option.priceSource === "SG" &&
                    option.sgServiceId !== null &&
                    option.sgServiceId !== undefined
            ) && sgIds.size === 1;

        const key = oneSgService ? `sg:${[...sgIds][0]}` : `tmdb:${provider.tmdbProviderId}`;

        if (!combined.has(key)) {
            combined.set(key, {
                key,
                providerName: oneSgService
                    ? priced[0].serviceName || provider.providerName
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

    return [...combined.values()].map(({seen, ...group}) => ({
        ...group,
        options: group.options.sort(
            (a, b) =>
                OFFER_TYPES.findIndex((t) => t.type === a.type) -
                    OFFER_TYPES.findIndex((t) => t.type === b.type) ||
                Number(a.price) - Number(b.price)
        )
    }));
}

function isBundle(option) {
    if (option.type !== "sub" || option.priceSource !== "SG") return false;
    return (
        option.relationshipType === "bundle_component" ||
        option.priceApplicability === "bundle_option" ||
        /\bbundle\b/i.test(option.serviceName || "") ||
        /\bbundle\b/i.test(option.planName || "")
    );
}

function optionLabel(option) {
    const planName = String(option.planName || "").trim();
    const serviceName = String(option.serviceName || "").trim();

    // SG stores some plans under a descriptive bundle service, but gives the
    // individual plans only generic labels like "Bundle with ads".
    // Display both pieces so visitors know which services the bundle includes.
    const genericBundle = planName.match(/^bundle\s+(with(?:out)?\s+ads)$/i);
    if (isBundle(option) && genericBundle && serviceName) {
        return `${serviceName} (${genericBundle[1].toLowerCase()})`;
    }

    return (
        [planName, option.format].filter(Boolean).join(" · ") ||
        (option.type === "sub" ? "Subscription" : "Digital")
    );
}

function rowsForCategory(options) {
    const rows = new Map();

    for (const option of options) {
        const combineBillingPeriods =
            option.type === "sub" &&
            option.priceSource === "SG" &&
            ["month", "year"].includes(option.billingInterval);

        // One SG service, plan, and currency; monthly and annual prices belong
        // on the same row. Keep different services and plans separate.
        const key = combineBillingPeriods
            ? JSON.stringify([
                  "sg-plan",
                  option.sgServiceId,
                  option.planName,
                  option.currency,
                  option.relationshipType
              ])
            : optionIdentity(option);

        if (!rows.has(key)) {
            rows.set(key, {
                key,
                label: optionLabel(option),
                bundle: isBundle(option),
                options: []
            });
        }
        rows.get(key).options.push(option);
    }

    return [...rows.values()]
        .map((row) => {
            row.options.sort((a, b) => {
                const order = {month: 0, year: 1};
                return (
                    (order[a.billingInterval] ?? 2) - (order[b.billingInterval] ?? 2) ||
                    Number(a.price) - Number(b.price)
                );
            });

            // Prefer the monthly billed price when sorting a plan with both periods.
            // Otherwise use the annual price's monthly equivalent for comparison.
            const monthly = row.options.filter((option) => option.billingInterval === "month");
            const candidates = monthly.length ? monthly : row.options;
            row.sortPrice = Math.min(
                ...candidates.map((option) =>
                    option.billingInterval === "year"
                        ? Number(option.price) / 12
                        : Number(option.price)
                )
            );
            return row;
        })
        .sort((a, b) => a.sortPrice - b.sortPrice || a.label.localeCompare(b.label));
}

function ProviderLogo({name, logoUrl}) {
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

function PriceAmount({option}) {
    const interval =
        option.billingInterval === "month" ? "/mo" : option.billingInterval === "year" ? "/yr" : "";
    const text = `${displayPrice(option)}${interval}`;
    const link =
        typeof option.webUrl === "string" && /^https:\/\//i.test(option.webUrl)
            ? option.webUrl
            : null;

    return link ? (
        <a
            className="title-prices__price-value"
            href={link}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={`View ${option.type} offer for ${text} at ${option.sourceName}`}
        >
            {text}
        </a>
    ) : (
        <strong className="title-prices__price-value">{text}</strong>
    );
}

function PriceRow({row}) {
    const showScope = row.options.some((option) => option.priceScope === "unspecified_tv_unit");

    return (
        <li className="title-prices__option">
            <span className="title-prices__option-details">
                <span>{row.label}</span>
                {showScope && (
                    <span className="title-prices__scope">TV unit; scope unconfirmed</span>
                )}
            </span>
            <span className="title-prices__option-right">
                {row.options.map((option, index) => (
                    <Fragment key={optionIdentity(option)}>
                        {index > 0 && (
                            <span className="title-prices__price-divider" aria-hidden="true">
                                ·
                            </span>
                        )}
                        <PriceAmount option={option} />
                    </Fragment>
                ))}
            </span>
        </li>
    );
}

function PriceCategory({heading, rows, extraClass = ""}) {
    if (rows.length === 0) return null;
    return (
        <div className={`title-prices__category ${extraClass}`}>
            <h4>{heading}</h4>
            <ul className="title-prices__options">
                {rows.map((row) => (
                    <PriceRow row={row} key={row.key} />
                ))}
            </ul>
        </div>
    );
}

export default function TitlePrices({tmdbId, mediaType}) {
    const [data, setData] = useState(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);

    useEffect(() => {
        const controller = new AbortController();
        setLoading(true);
        setError(null);
        setData(null);

        getTitlePrices(tmdbId, mediaType, {signal: controller.signal})
            .then((result) => {
                if (!controller.signal.aborted) setData(result);
            })
            .catch((err) => {
                if (!controller.signal.aborted) setError(err.message);
            })
            .finally(() => {
                if (!controller.signal.aborted) setLoading(false);
            });

        return () => controller.abort();
    }, [tmdbId, mediaType]);

    const providers = useMemo(() => buildVisibleProviders(data?.providers), [data]);

    return (
        <div className="title-prices">
            <h2 className="title-prices__heading">Where to watch</h2>
            {loading && (
                <p className="title-prices__status" role="status">
                    Loading prices…
                </p>
            )}
            {!loading && error && (
                <p className="title-prices__status" role="alert">
                    {error}
                </p>
            )}
            {!loading && !error && providers.length === 0 && (
                <p className="title-prices__status">No priced offers found for this title.</p>
            )}
            {!loading && !error && providers.length > 0 && (
                <div className="title-prices__grid">
                    {providers.map((provider) => {
                        const subscriptionRows = rowsForCategory(
                            provider.options.filter((option) => option.type === "sub")
                        );
                        const standaloneRows = subscriptionRows.filter((row) => !row.bundle);
                        const bundleRows = subscriptionRows.filter((row) => row.bundle);
                        const rentRows = rowsForCategory(
                            provider.options.filter((option) => option.type === "rent")
                        );
                        const buyRows = rowsForCategory(
                            provider.options.filter((option) => option.type === "buy")
                        );

                        return (
                            <article className="title-prices__card" key={provider.key}>
                                <div className="title-prices__provider">
                                    <ProviderLogo
                                        name={provider.providerName}
                                        logoUrl={provider.logoUrl}
                                    />
                                    <h3>{provider.providerName}</h3>
                                </div>
                                <PriceCategory heading="Subscriptions" rows={standaloneRows} />
                                <PriceCategory heading="Rent" rows={rentRows} />
                                <PriceCategory heading="Buy" rows={buyRows} />
                                <PriceCategory
                                    heading="Bundles"
                                    rows={bundleRows}
                                    extraClass="title-prices__category--bundles"
                                />
                            </article>
                        );
                    })}
                </div>
            )}
            {!loading &&
                !error &&
                providers.some((provider) =>
                    provider.options.some((option) => option.priceScope === "unspecified_tv_unit")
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
