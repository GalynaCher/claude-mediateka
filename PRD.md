# Product requirements: Mediateka

## Product

Mediateka is a REST API for people who keep a personal list of books, movies, series and games. Each user tracks what they plan to start, what is in progress and what they completed, and rates completed items.

There is no frontend: clients use HTTP. The project runs only locally. It is a learning project with fictional data.

## Main features

- **Account:** register, log in, log out, see the current user. Registration also logs the user in.
- **Items:** add, view, change and delete an item. An item has a title, a type, a status, a rating and a completion date.
- **List:** view own items in pages, newest added first, with optional filters by type and status and optional sorting by rating.

## Business rules

### Confirmed by the product owner

- Each user has their own list. Users do not see each other's items.
- A rating is an integer from 1 to 5.
- Only completed items have a rating.
- The list can be sorted by rating, from highest to lowest or from lowest to highest. In both directions, items without a rating come last, and items with the same rating are ordered newest added first.
- The list can be filtered by one type. The filter works together with the status filter, sorting and pages, and the totals count only the filtered items.

### Current behavior, not confirmed

These rules come from the code. Confirm one with the product owner before you treat it as a requirement.

Items:

- The type is `book`, `movie`, `series` or `game`, and can change after creation.
- The status is `planned`, `in_progress` or `completed`. New items are `planned` by default. Any status can change to any other.
- A title has 1 to 100 characters, without spaces at the start and end.
- The rating is optional for a completed item. It can change, but it cannot be removed while the item stays completed.
- The server sets the completion date to the current time when an item becomes completed. The user cannot set it. It does not change while the item stays completed.
- When an item leaves `completed`, its rating and completion date are erased.
- A request that sends a rating for an item that is not completed is rejected.
- Duplicate items are allowed.
- Deletion is immediate and permanent.
- Another user's item looks the same as an item that does not exist: "not found".
- A page has 20 items by default and 100 at most.

Accounts:

- An email belongs to one account. Uppercase and lowercase letters are treated as the same.
- A new password has at least 8 characters.
- A session lasts 7 days from login and is not extended by use. A user can have several sessions; logout ends only the current one.
- A failed login does not say whether the email exists, but registration does say that an email is taken.

## Open questions

1. What is planned next? Will there be a frontend or a deployment?
2. Should the rating and completion date be erased when an item leaves `completed`, for example for a rewatch?
3. Can a user set a past completion date? Is it an exact time or a calendar day?
4. Is the rating optional for a completed item? Can a user remove it?
5. Are three statuses enough, or is one such as "dropped" needed?
6. Can the type change after creation? Will there be more types?
7. Can a user have two items with the same title and type?
8. Is deletion permanent, or is a trash needed?
9. Apart from the filters by type and status and sorting by rating, which filters, search or sorting does the list need? Should unknown query parameters be ignored or rejected?
10. Are password recovery, account deletion, shared lists or an administrator role needed?
