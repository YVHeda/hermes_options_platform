# Options Research Platform — Phase 1

A transparent, modular options valuation and research foundation. It is an analysis tool: no output is a buy/sell recommendation.

## Before you start

You do not need to understand the code to run this application. You only need:

1. A computer with an internet connection.
2. [Node.js](https://nodejs.org/) version 18 or newer. On the Node.js website, choose the **LTS** download and accept the standard installation options.
3. A web browser such as Chrome, Edge, or Firefox.

Node.js is a small program that lets your computer run this application. It is free.

## Run the application

### Windows: step-by-step

1. Open the folder that contains this project in File Explorer.
2. Click the folder address bar, type `powershell`, and press **Enter**. A blue or black command window will open in the correct folder.
3. Copy and paste the command below, then press **Enter**:

   ```powershell
   node src/server.js
   ```

4. Wait until you see a message similar to `Options Research Platform running at http://localhost:3000`.
5. Open your web browser and go to [http://localhost:3000](http://localhost:3000).
6. Enter a US stock ticker (for example, `AAPL`) and select **Load options**. Choose an expiration date, then click any row in the table. The analysis appears beside the table, or below it on a small screen.

Keep the PowerShell window open while you use the application. To stop the application later, click that window and press **Ctrl + C**.

### Optional: change the address or port

By default the application accepts connections only from your own computer (address `127.0.0.1`, port `3000`). Two settings change this. Enter them in the same PowerShell window before you start the application:

```powershell
$env:PORT = "3001"
$env:HOST = "0.0.0.0"
node src/server.js
```

- `PORT` is useful when port 3000 is already in use.
- `HOST` set to `0.0.0.0` lets other devices on your network open the application. It has no password, so do this only on a network you trust. Leave `HOST` unset if you do not need it.

### If `node` is not recognized

This means Node.js is not installed correctly or your computer needs to be restarted after installing it. Install the current LTS version from [nodejs.org](https://nodejs.org/), restart the computer if asked, and repeat the steps above.

### Optional: run the built-in checks

Before using a copied version of the project, you can confirm that its financial-calculation checks pass:

```powershell
node --test
```

You should see a final result showing that all tests passed.

## GitHub connection and saving your work

This copy of the project is normally already connected to its GitHub home:

[github.com/YVHeda/hermes_options_platform](https://github.com/YVHeda/hermes_options_platform)

In plain language: the files on your computer are linked to that online repository. You do **not** need to run `git init` or add the GitHub address again. To save to a repository of your own instead, follow [Create a new GitHub connection](#create-a-new-github-connection-only-if-needed).

### Save your changes to GitHub

Whenever you or a developer changes the project, use these steps to make an online backup:

1. Open PowerShell in the project folder.
2. Run the following commands one at a time:

   ```powershell
   git add .
   git commit -m "Describe what changed"
   git push
   ```

3. Replace `Describe what changed` with a short note, such as `Improve options chain filters`.
4. If GitHub opens a sign-in page, sign in to your GitHub account and return to PowerShell.
5. Refresh the repository page in your browser. Your latest changes should be visible there.

If PowerShell says there is nothing to commit, that simply means no project files have changed since the last save.

### Get changes made on GitHub or another computer

Before starting work on a different computer—or after editing files directly on GitHub—open PowerShell in the project folder and run:

```powershell
git pull
```

This downloads the latest saved version from GitHub. Do this before making local changes whenever possible; it helps prevent conflicts between two versions of the same file.

### Check whether GitHub is connected

You can confirm the connection at any time with:

```powershell
git remote -v
```

You should see the repository address `https://github.com/YVHeda/hermes_options_platform.git` twice: once for downloading and once for uploading. If you connected the project to your own repository, you should see that address instead.

### If Git asks who you are

This can happen the first time you save a change from a new computer. Enter the following commands, replacing the example details with your own name and the email address linked to your GitHub account:

```powershell
git config --global user.name "Your Name"
git config --global user.email "you@example.com"
```

Then repeat the save steps above.

## Create a new GitHub connection (only if needed)

GitHub is an online home for project files. The steps below create your own copy there so it can be backed up, shared, or moved to another computer.

### 1. Create a GitHub account

1. Visit [github.com](https://github.com/).
2. Select **Sign up** and follow the prompts.
3. Verify your email address if GitHub asks you to do so.

### 2. Create an empty repository

1. While signed in to GitHub, click the **+** button in the top-right corner and choose **New repository**.
2. Give it a name, such as `options-research-platform`.
3. Choose **Private** if the project is only for you or selected collaborators. Choose **Public** only if you are happy for anyone to see the code.
4. Leave **Add a README file**, **Add .gitignore**, and **Choose a license** unchecked. This project already has these kinds of files where needed.
5. Click **Create repository**.
6. Leave the GitHub page open. It will show a web address that ends in `.git`.

### 3. Install Git (one time only)

Git is the tool that transfers project files to GitHub.

1. Download Git from [git-scm.com/download/win](https://git-scm.com/download/win).
2. Run the installer. The default choices are suitable for most people.
3. Close and reopen PowerShell after the installation completes.

### 4. Upload the project

Open PowerShell in the project folder using the same method described in **Run the application**, then follow these steps. In the commands, replace `YOUR-GITHUB-REPOSITORY-ADDRESS` with the address shown by GitHub after you created the repository. It will look similar to:

```text
https://github.com/your-name/options-research-platform.git
```

**First, check whether this copy is already connected to a repository:**

```powershell
git remote -v
```

**Then run the one command that matches what you see:**

- **Lines starting with `origin`:** the copy is already connected, usually to the original project. Point it to your new repository:

  ```powershell
  git remote set-url origin YOUR-GITHUB-REPOSITORY-ADDRESS
  ```

- **Nothing at all:** the copy has no connection yet. Add one:

  ```powershell
  git remote add origin YOUR-GITHUB-REPOSITORY-ADDRESS
  ```

- **A message containing `not a git repository`:** set up Git in this folder first, then add the connection:

  ```powershell
  git init
  git remote add origin YOUR-GITHUB-REPOSITORY-ADDRESS
  ```

**Run `git remote -v` again and check that both lines show your own repository address.** Do not continue if they show a different address, because the next commands upload to the address shown.

**Finally, upload the project, one command at a time:**

```powershell
git add .
git commit -m "Initial version of options research platform"
git branch -M main
git push -u origin main
```

If Git says there is nothing to commit, continue with the next command.

The first time you use `git push`, GitHub may ask you to sign in through a browser. Complete that sign-in, then return to PowerShell. Refresh your GitHub repository page when the upload finishes; your files should be listed there.

### Upload later changes

Whenever you make changes and want to save a new version to GitHub, open PowerShell in the project folder and run:

```powershell
git add .
git commit -m "Describe what you changed here"
git push
```

Replace the text inside the quotation marks with a short description, such as `Add new volatility chart`.

### Important privacy note

This project does not require an account or API key in its default setup. If you later add passwords, API keys, or personal data, do **not** upload them to GitHub. Store them in a `.env` file, which is already excluded by `.gitignore`, and keep the repository private.

The application uses Cboe's delayed public option feed for chain quotes and IV, Yahoo Finance's public chart endpoint for daily history, and Nasdaq public summary fields for basic company context. If a source fails, the app reports the missing data; it does not invent a quote.

## What is implemented

- Replaceable market-data provider contract, normalization, provenance, and short-lived cache
- Delayed option-chain lookup and underlying quote, shown with the provider's own quote time
- Black–Scholes–Merton price and Greeks (European-style)
- CRR binomial tree price with American exercise support
- Fair value from the model that matches the contract's exercise style: the tree for American contracts, Black–Scholes for European (cash-settled index) contracts
- 20/30/60/90-day realized-volatility calculation from daily history
- Configurable mispricing classification, liquidity assessment, confidence score, and plain-English cautions
- Probability/expiry payoff metrics and scenario repricing over the contract's remaining time
- Basic company fundamentals and event-risk flag where provider data is available
- A single-page research dashboard with chain filtering/sorting and scenario controls

## Important assumptions and limits

- The default risk-free rate (4.25%) is a centrally configured, visible assumption—not a live Treasury feed. Replace it with a rate provider before relying on production output.
- Cboe delayed quotes, Yahoo chart data, and Nasdaq public summaries may be unavailable, delayed, or rate-limited. Quotes should be independently verified before trading.
- Fair value uses realized volatility from daily closes (90 days, or 60, 30, or 20 when less history is available), not the option's own implied volatility. Pricing an option with its own implied volatility would only repeat the market price. The implied volatility is used for Greeks, probability, and scenarios.
- Realized volatility describes the past. A difference between fair value and market price often means only that the market expects a different volatility.
- Black–Scholes is European; the tree uses American exercise for American-style contracts. Both share the same volatility, dividend, and rate assumptions, so agreement between them is not independent confirmation.
- When there is no realized volatility, fair value is unavailable. When there is no usable market price, the comparison, break-even, and maximum loss are unavailable. A last trade is used as the market price only when there is no usable midpoint and the trade is recent and consistent with the current quote.
- Time to expiry runs to 4:00 pm New York time on the expiration date. Contracts that stop trading earlier, such as some morning-settled index options, are not treated separately.
- Adjusted (non-standard) contracts are left out of the chain.
- An unknown dividend yield is treated as 0% and flagged. An unknown earnings date lowers the confidence score.
- Fundamental and event coverage are provider-dependent. Missing fields stay visibly missing.
- This is not investment advice and model-implied value does not guarantee returns.

See [architecture documentation](docs/ARCHITECTURE.md) and [planned extensions](docs/FUTURE_EXTENSIONS.md).
