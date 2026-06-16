# 🏎️ ColorSort Racer — CodeGate School

A real-time multiplayer block-sorting game for up to 15 students.  
Students drive ghost cars and push their colored blocks into the correct sorted order — collaboratively running **Insertion Sort**!

---

## 🚀 Deploy to Railway

1. Go to [railway.app](https://railway.app) and sign in
2. Click **New Project → Deploy from GitHub repo** (or drag this folder)
3. Railway auto-detects Node.js — just click **Deploy**
4. Done! Share the generated URL with your students

No database needed — everything runs in memory.

---

## 🎮 How it Works

| Role   | How to enter                     |
|--------|----------------------------------|
| Student| Open the link, type name, pick a color |
| Admin  | Click "Admin Login", enter password `1962` |

### Game Flow
1. Students join in the **Lobby** and pick unique colors
2. Admin clicks **Start Game**
3. Blocks are randomly shuffled on the track
4. Each player drives their ghost car with **A/D** or **Arrow keys**
5. **Q** = push block left, **E** = push block right
6. Ghost cars pass through other players' blocks — you can only push your own color
7. Goal: sort all colored groups to match the **Target Order** at the top
8. When solved → confetti + algorithm explanation screen!

### Keyboard Controls
| Key        | Action        |
|------------|---------------|
| A / ←      | Move car left |
| D / →      | Move car right|
| Q          | Push block left |
| E          | Push block right |

---

## ⚙️ Config

Edit `server.js` to change:
- `ADMIN_PASSWORD` (default: `1962`)
- `MAX_PLAYERS` (default: `15`)
- `MAX_BLOCKS_PER_PLAYER` (default: `6`)

---

## 🧠 Algorithm Connection

After winning, students see how they performed **Insertion Sort** — each player found where their colored group belongs and pushed elements out of the way. This maps directly to:

```python
for i in range(1, len(arr)):
    key = arr[i]
    j = i - 1
    while j >= 0 and arr[j] > key:
        arr[j+1] = arr[j]
        j -= 1
    arr[j+1] = key
```

---

## Tech Stack
- **Backend**: Node.js + Express + Socket.io
- **Frontend**: Vanilla HTML/CSS/JS (no build step)
- **Hosting**: Railway (free tier supports 15 concurrent users easily)
