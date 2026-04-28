import { describe, it, expect, beforeEach } from 'vitest';
import request from 'supertest';
import { createSandboxApp } from './server.js';
import { Express } from 'express';

describe('Sandbox Task API', () => {
  let app: Express;

  beforeEach(() => {
    app = createSandboxApp();
  });

  it('GET /api/tasks lists tasks', async () => {
    const res = await request(app).get('/api/tasks');
    expect(res.status).toBe(200);
    expect(res.body.tasks).toHaveLength(2);
    expect(res.body.tasks[0].title).toBe('Buy groceries');
  });

  it('POST /api/tasks creates a new task', async () => {
    const res = await request(app)
      .post('/api/tasks')
      .send({ title: 'New Test Task', priority: 5 });
    
    expect(res.status).toBe(201);
    expect(res.body.id).toBe('3');
    expect(res.body.title).toBe('New Test Task');
    expect(res.body.priority).toBe(5);

    const getRes = await request(app).get('/api/tasks');
    expect(getRes.body.tasks).toHaveLength(3);
  });

  it('PATCH /api/tasks/:id updates a task', async () => {
    const res = await request(app)
      .patch('/api/tasks/1')
      .send({ title: 'Buy more groceries' });
    
    expect(res.status).toBe(200);
    expect(res.body.title).toBe('Buy more groceries');
    expect(res.body.priority).toBe(1); // Should preserve unchanged fields
  });

  it('DELETE /api/tasks/:id removes a task', async () => {
    const delRes = await request(app).delete('/api/tasks/1');
    expect(delRes.status).toBe(204);

    const getRes = await request(app).get('/api/tasks');
    expect(getRes.body.tasks).toHaveLength(1);
    expect(getRes.body.tasks[0].id).toBe('2');
  });
});
