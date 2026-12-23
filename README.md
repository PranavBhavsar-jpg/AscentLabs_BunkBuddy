# BunkBuddy — Smart Student Attendance Calculator

> **"Your attendance. Your freedom. Your calculations."**

BunkBuddy is a sleek, responsive, zero-dependency web application built with HTML5, CSS3, and Vanilla JavaScript that helps students monitor their college attendance against the **75% attendance rule**. Instantly find out how many classes you can safely miss or how many consecutive classes you must attend to stay on track — plus track multiple subjects with true weighted combined attendance.

## Main Features

- **Instant Smart Calculator**: Real-time recalculation as you type, plus a dedicated **Calculate Attendance** button and quick **Reset**.
- **Visual Analytics Dashboard**:
  - Animated circular SVG progress gauge with a **75% target marker** notch.
  - Horizontal progress bar with a crisp **75% target line**.
  - Live summary tiles for **Current %**, **Total**, **Attended**, and **Missed** classes.
  - Friendly, projection-backed verdict messages showing exact outcomes (e.g., percentage after missing one extra class or attending the recovery streak).
- **Strict Inline Validation**: Rejects empty inputs, negative values, zero total classes (`0/0`), decimals, and `attended > total` with clear inline error messages and neutral result states so misleading figures are never shown.
- **Multi-Subject Attendance Tracker**:
  - Add, inspect, quick-log (`+ Attend` / `+ Miss`), delete, or clear all subjects (with inline confirmation).
  - Automatically computes **Overall Combined Attendance** from the **sum of all classes** (`sum(attended) / sum(total)`), never an unweighted average of subject percentages.
  - Persists saved subjects in `localStorage` so your tracker stays intact across refreshes while keeping the main calculator effortless to use standalone.
- **Responsive Dark SaaS UI**: Mobile-first layout designed for phones, tablets, and desktops with zero horizontal scrolling, smooth animations, and accessible contrast.

## Technologies Used

- **HTML5** (semantic markup, accessible ARIA labels, inline SVGs)
- **CSS3** (custom properties, Flexbox, CSS Grid, responsive breakpoints, smooth transitions & keyframe micro-animations)
- **Vanilla JavaScript (ES6+)** (modular pure calculation, validation, storage, and DOM rendering functions; no frameworks, backend, or database)

## Project Structure

```text
AscentLabs_BunkBuddy/
├── index.html      # Semantic dashboard layout and inline SVG graphics
├── style.css       # Dark navy + electric lime design system & responsive styles
├── script.js       # Calculation engine, validation, tracker state & DOM updates
└── README.md       # Project documentation
```

## How to Run Locally

No build tools, package managers, or backend servers are required.

1. **Clone or download** this folder to your computer.
2. **Open `index.html`** directly in any modern browser (Chrome, Edge, Firefox, Safari).

Alternatively, if you prefer serving it locally (for example, with Python):

```bash
python -m http.server 8000
```

Then visit `http://localhost:8000` in your browser.

## Calculation Formulas

| Condition | Formula | Result |
| --- | --- | --- |
| **Percentage** | `(attended / total) * 100` | Current attendance percentage |
| **Above 75%** | `Math.floor((4 * attended / 3) - total)` | Maximum additional classes you can safely miss |
| **Exactly 75%** | `4 * attended === 3 * total` | `0` safe additional missed classes |
| **Below 75%** | `(3 * total) - (4 * attended)` | Minimum consecutive classes required to reach 75% |

## Sample Calculation Outputs

| Attended | Total | Percentage | Status | Output |
| :---: | :---: | :---: | :---: | --- |
| `35` | `40` | `87.5%` | Safe Zone | **6** safe additional missed classes (`35/46 = 76.1%`, `35/47 = 74.5%`) |
| `30` | `40` | `75%` | On Target | **0** safe additional missed classes (`30/41 = 73.2%`) |
| `20` | `40` | `50%` | Below 75% | **40** consecutive classes needed (`60/80 = 75%`) |
| `25` | `40` | `62.5%` | Below 75% | **20** consecutive classes needed (`45/60 = 75%`) |

> **Note on `25 / 40`:** Applying the exact formula `(3 × total) − (4 × attended)` yields `(3 × 40) − (4 × 25) = 120 − 100 = 20` consecutive classes to reach **75%** (`45 / 60 = 75%`). Attending 35 consecutive classes would instead reach `60 / 75 = 80%`.

## Validation Test Cases

| Input (Attended / Total) | Expected Behavior |
| :---: | --- |
| `0 / 0` | Rejected inline: total classes held must be greater than 0 |
| `45 / 40` | Rejected inline: classes attended cannot exceed total classes held |
| `-5 / 40` or `10 / -20` | Rejected inline: negative values are not allowed |
| `12.5 / 20` | Rejected inline: decimals are not allowed (whole numbers only) |
| Empty fields + Calculate | Rejected inline: prompts user to enter both values without showing fake results |

## Screenshots

> Add screenshots of your live BunkBuddy dashboard here after capturing them.

| Desktop Dashboard | Calculation | Multi-Subject Tracker |
| :---: | :---: | :---: |
| <img width="1031" height="672" alt="image" src="https://github.com/user-attachments/assets/4e4583e5-a52b-4a64-aa8f-f9680140f446" /> |
 | <img width="1111" height="503" alt="image" src="https://github.com/user-attachments/assets/7d9d46bd-9e27-470e-861e-e1d48648a30d" /> | 
| <img width="1051" height="660" alt="image" src="https://github.com/user-attachments/assets/a1897e09-2f41-4a92-8da7-16c90dc62bc7" /> |
