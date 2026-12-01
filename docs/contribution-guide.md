# Contribution guide

## Repository and lead branch

The team repository is [Ghanendra3366/FOOD-DELIVERY-AND-RESTAURANT-MANAGEMENT-SYSTEM](https://github.com/Ghanendra3366/FOOD-DELIVERY-AND-RESTAURANT-MANAGEMENT-SYSTEM). Clone it before making Git commits, then create the lead's feature branch:

```powershell
git clone https://github.com/Ghanendra3366/FOOD-DELIVERY-AND-RESTAURANT-MANAGEMENT-SYSTEM.git
cd FOOD-DELIVERY-AND-RESTAURANT-MANAGEMENT-SYSTEM
git switch -c feature/lead-auth-customer-cart
git push -u origin feature/lead-auth-customer-cart
```

Other team members should create their own feature branches from the team's current base branch. Each member must authenticate to GitHub using their own account before pushing. Never share passwords or personal access tokens in the repository, messages, or commits.

## Team branch examples

```powershell
git switch -c feature/member-2
git push -u origin feature/member-2
git switch <base-branch>
git switch -c feature/member-3
git push -u origin feature/member-3
git switch <base-branch>
git switch -c feature/member-4
git push -u origin feature/member-4
```

## Everyday member workflow

```powershell
git switch feature/member-2
git pull --rebase origin main
# make only assigned changes
git add pages css assets
git commit -m "feat: add customer order tracking page"
git push
```

When a member needs the latest main branch, use `git pull --rebase origin main` before coding and resolve any conflicts on their own feature branch.

## Commit convention

Use Conventional Commits:

- `feat:` new page or user-visible capability
- `fix:` broken links, layout, or accessibility correction
- `style:` visual/CSS-only refinement
- `refactor:` structure improvement without UI behavior change
- `docs:` documentation only
- `chore:` maintenance

## Pull request checklist

- Describe what was changed and which pages are affected.
- State the tested viewport sizes.
- Check links, labels, image alt text, heading order, and focus visibility.
- Keep changes within the assigned area. Server-side changes must validate inputs, enforce access on each request, and keep secrets out of the repository.
- Do not add secrets or unrelated files.
- Request review from the team lead; only the lead merges approved work into `main`.

