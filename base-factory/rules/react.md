---
paths:
  - "**/*.{tsx,jsx}"
---

# React

## Enforced by

- React Compiler handles memoization. Don't write `useMemo` or `useCallback`. The exception is keeping an effect's dependency stable.
- `eslint-plugin-react-hooks`, recommended preset, run by the shared lint hook after every edit.

## Judgment

- **No forced re-renders:** derive values during render, and use effects only to sync with systems outside React. State managed this way never needs a footgun like an effect that sets state or a key reset.
- **Data through helpers:** components get server data through shared helpers such as a fetcher, never inline. A library is optional.
- **State at the lowest owner:** put state in the lowest component that needs it, and lift it only when a sibling needs it too. When many components across the tree need the same state, use a global state library, not props passed down many levels or state at the root.
- **Small components:** one component per file, with its hook, test and styles next to it.
- **Parallel requests:** start independent requests together, not one after another.
- **Literal class names (Tailwind):** write class names literally, never build them as strings like `bg-${color}`: Tailwind only finds complete class names. Variants become maps of full class strings.
