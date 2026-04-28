import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export function createSandboxApp() {
  const app = express();
  app.use(express.json());
  app.use(express.static(path.join(__dirname, 'public')));

  let tasks: { id: string; title: string; due_date?: string; priority?: number }[] = [
    { id: '1', title: 'Buy groceries', priority: 1 },
    { id: '2', title: 'Finish MVP', due_date: '2026-05-01', priority: 2 }
  ];
  let nextId = 3;

  app.get('/api/tasks', (req, res) => {
    res.json({ tasks });
  });

  app.post('/api/tasks', (req, res) => {
    const { title, due_date, priority } = req.body;
    if (!title) {
      return res.status(400).json({ error: 'Title is required' });
    }
    const newTask = {
      id: String(nextId++),
      title,
      due_date,
      priority
    };
    tasks.push(newTask);
    res.status(201).json(newTask);
  });

  app.patch('/api/tasks/:id', (req, res) => {
    const { id } = req.params;
    const taskIndex = tasks.findIndex(t => t.id === id);
    if (taskIndex === -1) {
      return res.status(404).json({ error: 'Task not found' });
    }

    const { title, due_date, priority } = req.body;
    tasks[taskIndex] = {
      ...tasks[taskIndex],
      ...(title && { title }),
      ...(due_date && { due_date }),
      ...(priority && { priority })
    };

    res.json(tasks[taskIndex]);
  });

  app.delete('/api/tasks/:id', (req, res) => {
    const { id } = req.params;
    const taskIndex = tasks.findIndex(t => t.id === id);
    if (taskIndex === -1) {
      return res.status(404).json({ error: 'Task not found' });
    }

    tasks.splice(taskIndex, 1);
    res.status(204).send();
  });

  return app;
}

// If executed directly, start the server
if (import.meta.url === `file://${process.argv[1]}`) {
  const app = createSandboxApp();
  const PORT = process.env.PORT || 3000;
  app.listen(PORT, () => {
    console.log(`Sandbox server running at http://localhost:${PORT}`);
    console.log(`Frontend at http://localhost:${PORT}/tasks.html`);
  });
}
