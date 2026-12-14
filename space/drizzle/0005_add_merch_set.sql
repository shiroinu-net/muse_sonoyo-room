CREATE TABLE `merch_set` (
  `id` text PRIMARY KEY NOT NULL,
  `position` integer NOT NULL,
  `name` text NOT NULL,
  `price` integer NOT NULL,
  `items_json` text NOT NULL,
  `updated_at` integer NOT NULL
);
