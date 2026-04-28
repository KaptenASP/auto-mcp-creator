document.addEventListener('DOMContentLoaded', () => {
  const tasksContainer = document.getElementById('tasks-container');
  const createForm = document.getElementById('create-form');

  async function loadTasks() {
    try {
      const res = await fetch('/api/tasks');
      const data = await res.json();
      renderTasks(data.tasks);
    } catch (e) {
      console.error(e);
      tasksContainer.innerHTML = '<p class="danger">Failed to load tasks</p>';
    }
  }

  function renderTasks(tasks) {
    if (tasks.length === 0) {
      tasksContainer.innerHTML = '<p>No tasks found.</p>';
      return;
    }

    tasksContainer.innerHTML = tasks.map(t => `
      <div class="task" id="task-${t.id}">
        <strong>${t.title}</strong>
        ${t.priority ? `(Priority: ${t.priority})` : ''}
        ${t.due_date ? `<br><small>Due: ${t.due_date}</small>` : ''}
        
        <form onsubmit="updateTask(event, '${t.id}')">
          <input type="text" name="title" value="${t.title}" />
          <button type="submit">Update</button>
        </form>
        
        <button class="danger" onclick="deleteTask('${t.id}')" style="margin-top: 0.5rem;">Delete</button>
      </div>
    `).join('');
  }

  createForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const title = document.getElementById('new-title').value;
    const due_date = document.getElementById('new-date').value;
    const priority = document.getElementById('new-priority').value;

    const payload = { title };
    if (due_date) payload.due_date = due_date;
    if (priority) payload.priority = parseInt(priority, 10);

    try {
      await fetch('/api/tasks', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      createForm.reset();
      loadTasks();
    } catch (e) {
      console.error(e);
    }
  });

  window.updateTask = async (e, id) => {
    e.preventDefault();
    const title = e.target.title.value;
    try {
      await fetch(`/api/tasks/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title })
      });
      loadTasks();
    } catch (e) {
      console.error(e);
    }
  };

  window.deleteTask = async (id) => {
    try {
      await fetch(`/api/tasks/${id}`, { method: 'DELETE' });
      loadTasks();
    } catch (e) {
      console.error(e);
    }
  };

  // Initial load
  loadTasks();
});
