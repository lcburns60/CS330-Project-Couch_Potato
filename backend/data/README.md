# Data

The `data/` directory contains static reference data used by the backend to
associate streaming providers across The Movie Database (TMDB), Watchmode, and
Subscription Gauge. These services use different provider identifiers and naming
conventions, so a common mapping is needed to relate title availability to
subscription pricing and other streaming offers.

## Directory Contents

| File | Purpose |
| --- | --- |
| `provider_id_map_normalized.csv` | Maps TMDB provider IDs to corresponding Watchmode source IDs and Subscription Gauge provider IDs. |

## Provider Mapping

The CSV uses TMDB provider IDs as the reference identifiers. Each row represents
one relationship between a TMDB provider and a provider in an external service.
A single TMDB provider may have multiple rows because it can correspond to
multiple external sources, subscription plans, bundles, or hosted channels.

The file also includes mappings for certain transactional storefronts, which
are distinct from subscription services.

### CSV Fields

| Column | Description |
| --- | --- |
| `tmdb_provider_id` | Provider identifier assigned by TMDB. |
| `tmdb_provider_name` | Provider name used by TMDB. |
| `source_system` | External service: `WM` for Watchmode or `SG` for Subscription Gauge. |
| `external_provider_id` | Provider or source identifier in the external service. |
| `external_provider_name` | Provider or source name in the external service. |
| `wm_host_source_id` | Watchmode identifier of the hosting platform, when applicable. |
| `wm_host_source_name` | Name of the hosting platform, when applicable. |
| `relationship_type` | Type of relationship between the TMDB and external provider. |
| `confidence` | Recorded confidence in the mapping, such as `high` or `Confirmed`. |
| `notes` | Additional explanations, exceptions, or verification details. |

### Relationship Types

| Type | Description |
| --- | --- |
| `direct` | Direct correspondence between providers. |
| `bundle_component` | A provider is included in a larger subscription bundle. |
| `channel_route` | A provider is available through another platform, such as an Amazon or Roku channel. |
| `plan_variant` | A specific subscription tier corresponds to a provider or plan in another service. |
| `brand_variant` | A provider label corresponds to a broader service or brand. |

For example, TMDB's Netflix provider ID `8` maps to Watchmode source ID `203`
and Subscription Gauge provider ID `1`.

## Maintenance

Update the mapping when provider identifiers, subscription plans, bundles, or
distribution channels change. Preserve the CSV header and existing relationship
types when adding records. Leave host fields empty when they do not apply.

Provider mappings establish relationships between services; The CSV
does not contain actual pricing or title availability data. In particular,
standalone subscriptions, hosted channels, and transactional storefronts should
not be treated as interchangeable.
