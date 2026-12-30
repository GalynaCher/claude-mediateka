# Sort by rating

## Goal

A user can see their best-rated or worst-rated items first, without paging through the whole list.

**Unrated** items here are all items without a rating: planned items, items in progress, and completed items that the user did not rate.

## Behavior

The feature is done when:

- `GET /media?sort=-rating` returns the user's list sorted by rating from highest to lowest.
- `GET /media?sort=rating` returns it from lowest to highest.
- In both directions, unrated items come after all rated items.
- In both directions, items with the same rating are ordered newest added first. Unrated items are ordered the same way among themselves.
- Sorting applies to the whole list before it is split into pages: page 2 continues the order of page 1. The totals are the same as without sorting.
- A request without `sort` returns the list as before: newest added first.
- Sorting works together with the status filter.
- A request with any other `sort` value gets a 400 response that names `sort` as the parameter with the problem.

## Edge cases

- **Status filter `planned` or `in_progress`:** the request succeeds. All items are unrated, so the order is newest added first in both directions.
- **Invalid sort value:** an unknown field (`sort=title`), an unknown direction (`sort=+rating`) and an empty value (`sort=`) each give 400.
- **Repeated `sort`:** a request with more than one `sort`, such as `?sort=rating&sort=-rating`, gives 400, as for an invalid value.
- **Unknown parameter name:** ignored, as today. Only the value of a known parameter is checked.

## Out of scope

- Sorting by other fields, such as title, completion date or type.
- Sorting by several fields that the user chooses.
- Filtering by type: a separate task in `ROADMAP.md`.
- Filtering by rating, such as "4 and higher".
- Remembering the chosen sorting between requests.
- Changes to the default order of the list.
- Rejecting unknown parameter names: open question 9 in `PRD.md`.
- Changes to the rules for ratings.

## Open questions

None.
