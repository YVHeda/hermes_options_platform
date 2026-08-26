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
6. Enter a US stock ticker (for example, `AAPL`), select an expiration date, and click a contract to analyze it.

Keep the PowerShell window open while you use the application. To stop the application later, click that window and press **Ctrl + C**.

### If `node` is not recognized

This means Node.js is not installed correctly or your computer needs to be restarted after installing it. Install the current LTS version from [nodejs.org](https://nodejs.org/), restart the computer if asked, and repeat the steps above.

### Optional: run the built-in checks

Before using a copied version of the project, you can confirm that its financial-calculation checks pass:

```powershell
node --test
```

You should see a final result showing that all tests passed.

## Put this project on GitHub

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

Open PowerShell in the project folder using the same method described in **Run the application**, then enter these commands one at a time:

```powershell
git init
git add .
git commit -m "Initial version of options research platform"
git branch -M main
git remote add origin YOUR-GITHUB-REPOSITORY-ADDRESS
git push -u origin main
```

Replace `YOUR-GITHUB-REPOSITORY-ADDRESS` with the address shown by GitHub after you created the repository. It will look similar to:

```text
https://github.com/your-name/options-research-platform.git
```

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
- Live option-chain lookup and underlying quote
- Black–Scholes–Merton price and Greeks (European-style)
- CRR binomial tree price with American exercise support
- 20/30/60/90-day realized-volatility calculation from daily history
- Model consensus, configurable mispricing classification, liquidity assessment, confidence score, and plain-English cautions
- Probability/expiry payoff metrics and scenario repricing
- Basic company fundamentals and event-risk flag where provider data is available
- A single-page research dashboard with chain filtering/sorting and scenario controls

## Important assumptions and limits

- The default risk-free rate (4.25%) is a centrally configured, visible assumption—not a live Treasury feed. Replace it with a rate provider before relying on production output.
- Cboe delayed quotes, Yahoo chart data, and Nasdaq public summaries may be unavailable, delayed, or rate-limited. Quotes should be independently verified before trading.
- Black–Scholes is European; the tree uses American exercise but both share volatility, dividend, and rate assumptions.
- Fundamental and event coverage are provider-dependent. Missing fields stay visibly missing.
- This is not investment advice and model-implied value does not guarantee returns.

See [architecture documentation](docs/ARCHITECTURE.md) and [planned extensions](docs/FUTURE_EXTENSIONS.md).
