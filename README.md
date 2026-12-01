# Next.js template

This is a Next.js template with shadcn/ui.

## Adding components

To add components to your app, run the following command:

```bash
npx shadcn@latest add button
```

This will place the ui components in the `components` directory.

## Using components

To use the components in your app, import them as follows:

```tsx
import { Button } from "@/components/ui/button";
```

## Database

Set `DATABASE_URL` to the pooled Neon connection string and
`DATABASE_URL_UNPOOLED` to the direct connection string for the same database
branch. For local development, use `.env.local`.

Import `db` from `@/lib/db` in server-side code. Define application tables in
`lib/db/schema.ts` and run `npm run db:push` to sync the schema to the branch
identified by `DATABASE_URL_UNPOOLED`.
