# Code Helper: Windows test checklist

Run these steps on a real Windows PC. Write down what happens at each step.

## 1. Start the app
- Double-click START.bat.
- The app opens with no red error box.

## 2. Fix my PC (read-only check first)
- Open More → Tools → Fix my PC.
- Pick an app that is installed and press Check.
- Expected: a short summary, with no changes made.
- Note: did it show the app name? Did it take longer than 1 minute?

## 3. Fix my PC (approved fixes)
- Press Open update page. Expected: Windows Settings opens.
- Press Clear temp files. Expected: a Windows approval box asks first. Press Cancel, then check nothing was deleted.
- Press Restart app only on a test app you do not need. Expected: the approval box appears first.

## 4. AI map
- Open More → Build and AI → AI map.
- Click a robot, paste a key, press Test. Expected: a clear pass or fail message.
- Press Save key only for a key you want to keep.

## 5. Writing help
- Type "teh bigest recieve" in the chat box. Expected: suggestions for each word.
- Press Tab on a partly typed word. Expected: it completes.

## 6. Project notes
- Choose a folder, then More → Project → Project notes.
- Save one change with "Save these files". Open PROJECT_NOTES.md.
- Expected: the log line has the change and a short reason.

## What to send back
- Each step: pass, fail, or not tried.
- For any fail: the exact message on screen, and the step number.
