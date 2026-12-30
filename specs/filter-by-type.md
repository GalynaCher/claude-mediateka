# Filter by type

## Goal

A user can see only their books, movies, series or games, without paging through the whole list.

## Behavior

The feature is done when:

- `GET /media?type=movie` returns only the user's movies. The other values are `book`, `series` and `game`.
- `totalItems` and `totalPages` count only the filtered items.
- The type filter works together with the status filter, sorting and pages. For example, `GET /media?type=movie&status=completed&sort=-rating` returns only completed movies, from the highest rating to the lowest.
- Filtering applies to the whole list before it is split into pages.
- A filtered list without `sort` is ordered newest added first.
- A request without `type` returns the list as before.
- A request with any other `type` value gets a 400 response that names `type` as the parameter with the problem.
- On the `/docs` page, the user chooses `type` from a dropdown with the four types.

## Edge cases

- **Invalid type value:** an unknown type (`type=music`), an empty value (`type=`) and different letter case (`type=Book`) each give 400.
- **Repeated `type`:** a request with more than one `type`, such as `?type=book&type=movie`, gives 400.
- **No matching items:** the request succeeds with 200, an empty list and totals of 0.

## Out of scope

- Choosing several types in one request.
- Excluding a type, such as "everything except games".
- The number of items of each type.
- A dropdown with only the types that the user already has in their list.
- New types or changes to the existing ones: open question 6 in `PRD.md`.
- Sorting by type.
- Rejecting unknown parameter names, such as `?typ=book`: open question 9 in `PRD.md`.
- Remembering the chosen filter between requests.

## Open questions

None.
