/**
 * TitlePrices.jsx
 *
 * Displays the "Where to watch" section for a movie or television show.
 * Retrieves provider and pricing data through the frontend title pricing API.
 *
 * Filters out offers without known, nonnegative prices, consolidates provider
 * aliases where appropriate, and removes duplicate offers. Groups subscription,
 * rental, purchase, and bundle prices into provider cards, combining monthly
 * and annual billing options for matching SubscriptionGauge plans.
 *
 * Handles loading, errors, empty results, and unavailable provider logos.
 * Preserves uncertainty about TV rental and purchase pricing scope rather
 * than presenting an unconfirmed price as the cost of an entire series.
 *
 * Data sources: TMDB (provider logos and availability), SubscriptionGauge (SG),
 * and Watchmode (pricing), as supplied by /api/titlePrices.js which calls the backend
 * titlePrices.js endpoint.
 * Public component: TitlePrices.
 */

import {Fragment, useEffect, useMemo, useState} from "react";

import {getTitlePrices} from "../api/titlePrices.js";

import "./TitlePrices.css";

// Defines the display order for supported offer categories.
const OFFER_TYPES = [
    {type: "sub", label: "Subscriptions"},
    {type: "rent", label: "Rent"},
    {type: "buy", label: "Buy"}
];

/**
 * Determines whether an offer has an explicitly known, usable price.
 * Rejects missing, non-finite, and negative prices while accepting zero.
 *
 * @param {Object|null|undefined} option - Pricing offer to evaluate.
 * @returns {boolean} Whether the offer satisfies the price checks.
 */
function hasKnownPrice(option) {
    return (
        option?.priceStatus === "known" &&
        option.price !== null &&
        option.price !== undefined &&
        Number.isFinite(Number(option.price)) &&
        Number(option.price) >= 0
    );
}

/**
 * Formats a known price using US English currency formatting.
 * Defaults to USD when no currency is supplied and falls back to a
 * two-decimal amount followed by the currency code if formatting fails.
 *
 * @param {Object} option - Offer containing a valid price and optional currency.
 * @returns {string} Formatted price without a billing interval suffix.
 */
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

/**
 * Builds a serialized identifier from an offer's source, service or provider
 * ID, plan, billing interval, format, price, and URL, together with its type.
 * Used to identify duplicate offers and supply React keys.
 *
 * @param {Object} option - Pricing offer to identify.
 * @returns {string} JSON-encoded offer identifier.
 */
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

/**
 * Prepares provider groups for display by discarding unpriced offers. 
 * Merges aliases when all priced offers for a provider belong to one 
 * SG subscription service; otherwise groups by TMDB provider ID. 
 * Removes duplicate offers within each group and sorts
 * them by offer type and numeric price.
 *
 * @param {Object[]|null|undefined} providers - Provider records from the pricing API.
 * @returns {Object[]} Display groups containing key, providerName, logoUrl,
 *     and sorted options; an empty array when no priced offers remain.
 */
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

/**
 * Identifies SG subscription offers that represent bundles using relationship
 * and price applicability metadata or the word "bundle" in a service or plan name.
 * Other offer types and pricing sources are not classified as bundles here.
 *
 * @param {Object} option - Pricing offer to classify.
 * @returns {boolean} Whether the offer is classified as a bundle.
 */
function isBundle(option) {
    if (option.type !== "sub" || option.priceSource !== "SG") return false;
    return (
        option.relationshipType === "bundle_component" ||
        option.priceApplicability === "bundle_option" ||
        /\bbundle\b/i.test(option.serviceName || "") ||
        /\bbundle\b/i.test(option.planName || "")
    );
}

/**
 * Builds a readable plan or digital offer label. Expands generic bundle
 * labels using the service name when available; otherwise combines the
 * plan name and format or supplies a default label.
 *
 * @param {Object} option - Pricing offer containing descriptive metadata.
 * @returns {string} Label displayed beside the offer's price.
 */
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

/**
 * Groups offers from one category into display rows. Monthly and annual SG
 * subscription prices are combined when their grouping fields match; other
 * offers are grouped by offer identity.
 *
 * Orders prices within each row by billing interval and amount, then sorts
 * rows by the lowest monthly price when available, or the lowest remaining
 * price (annual amounts divided by 12 for sorting only). Uses the row label
 * to break ties. Displayed annual prices remain annual totals.
 *
 * @param {Object[]} options - Known-price offers from a single category.
 * @returns {Object[]} Sorted rows containing key, label, bundle, options,
 *     and sortPrice properties.
 */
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

/**
 * Displays a provider logo or a fallback initial if the image is missing or
 * fails to load. Resets the image error state when the logo URL changes.
 *
 * @param {Object} props - Component configuration.
 * @param {string} props.name - Provider name used for alternative text and fallback.
 * @param {string|null} props.logoUrl - Provider image URL, if available.
 * @returns {JSX.Element} Provider logo or fallback initial.
 */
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

/**
 * Renders a formatted offer price with its monthly or annual billing suffix,
 * when applicable. Links to the offer in a new tab when its URL begins with
 * HTTPS; otherwise renders the price as noninteractive text.
 *
 * @param {Object} props - Component configuration.
 * @param {Object} props.option - Known-price offer with optional billing and URL data.
 * @returns {JSX.Element} Linked price or plain emphasized price text.
 */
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

/**
 * Displays a plan or offer label alongside one or more formatted prices.
 * Indicates when any offer in the row has an unconfirmed TV pricing unit.
 *
 * @param {Object} props - Component configuration.
 * @param {Object} props.row - Grouped price row produced by rowsForCategory.
 * @returns {JSX.Element} List item containing the label and associated prices.
 */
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

/**
 * Renders a named category of price rows, omitting the category when empty.
 *
 * @param {Object} props - Component configuration.
 * @param {string} props.heading - Category heading displayed above the rows.
 * @param {Object[]} props.rows - Grouped price rows to display.
 * @param {string} [props.extraClass=""] - Additional CSS class names.
 * @returns {JSX.Element|null} Category section or null if no rows exist.
 */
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

/**
 * Retrieves pricing information for a title and renders its provider cards.
 * Reloads when the title ID or media type changes and cancels obsolete
 * requests during effect cleanup. Displays loading, error, or empty-result
 * messages as appropriate, along with pricing scope notes and attribution.
 *
 * @param {Object} props - Component configuration.
 * @param {number|string} props.tmdbId - Positive integer TMDB title ID (or numeric string).
 * @param {"movie"|"show"} props.mediaType - Media type accepted by the pricing API.
 * @returns {JSX.Element} The title's "Where to watch" pricing section.
 */
export default function TitlePrices({tmdbId, mediaType}) {
    const [data, setData] = useState(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);

    // Reset the view and retrieve prices whenever the selected title changes.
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

        // Cancel the request on title changes or component unmount.
        return () => controller.abort();
    }, [tmdbId, mediaType]);

    // Rebuild display groups only when the pricing response changes.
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
                        // Keep standalone plans separate from bundles.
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
