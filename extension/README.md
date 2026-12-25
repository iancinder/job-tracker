# Application Autofill

A Chrome extension that fills in job applications. When you open one, it attaches your resume, waits for
the site to read it, corrects what the site got wrong, and fills in the rest from your profile. A panel lists
what it corrected, what to check and what it left for you. It never presses Submit.

## Install
1. Download the zip and unzip it, or use this folder as it is.
2. Open `chrome://extensions`, turn on **Developer mode**, choose **Load unpacked** and pick the folder.
3. On the settings page that opens, load your profile file and answer the common questions.

To update, replace the folder's contents and press the reload arrow on the extension's card. Your profile stays.
Don't remove the extension first: that deletes the profile. **Save a backup** in the settings writes it to a file.

## Use
- It starts by itself on Workday, Greenhouse, Lever, Ashby and other job systems it knows. On any other site it asks first.
- Applications with several pages are filled page by page: check each page and press its Next button yourself. On Workday, sign in yourself first.
- **Next issue**, or Alt+N, takes you to the next question it left for you, with the cursor in it. Once those are answered it goes through the ones to check.
- Click an item in the panel to go to it on the page. Anything you typed yourself is left alone.
- **Remember my answers** keeps your short answers for questions with the same wording.
- The toolbar icon brings the panel back. On other pages it opens the settings, where you can turn sites off.

## Privacy
Your profile and resume are kept in this browser's extension storage. The extension makes no network requests
of its own. Details leave the browser only through the form being filled in, and many sites store a resume or
a draft as soon as it is entered, before you submit. On a site it doesn't know it asks first and names the site,
also when the form sits in a frame, and it skips fields drawn so that nobody can see them. This repository is public: never commit a real profile.

## Limits
- It leaves a question blank when your profile doesn't hold the answer. It doesn't write essays or agree to terms.
- It doesn't create accounts or solve captchas.
- The Workday steps after sign-in are tested on a copy, not on a live account.
- If a site goes wrong, **Copy report** copies the questions and what happened to each, without your answers.

## Development
Plain JavaScript with no build step. `src/answers.js` turns a question into an answer, `dom.js` and `fields.js`
read and set controls, `rows.js` repairs work experience and education, `sites.js` detects applications,
`content.js` runs the steps and `panel.js` draws the card.

- Tests need Node and Playwright: `node tests/answers.test.js`, and the same for each `tests/*.test.js`.
- Try one page with a made-up person: `node tests/harness.js <url> [screenshot.png]`
- Change the made-up person: `python tests/make_profile.py`
- Build the zip: `sh pack.sh <output folder>`
