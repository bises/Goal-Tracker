import cors from 'cors';
import express from 'express';
import authRoutes from './routes/auth';
import calendarRoutes from './routes/calendar';
import goalRoutes from './routes/goals';
import projectRoutes from './routes/projects';
import ideaRoutes from './routes/ideas';
import taskRoutes from './routes/tasks';
import sessionRoutes from './routes/taskSessions';
import { errorHandler } from './middleware/errorHandler';

// Get version from environment variable or default to 1.0.0
const version = process.env.APP_VERSION?.trim() || '1.0.0';

const app = express();

app.use(cors());
app.use(express.json());

app.use('/api/auth', authRoutes);
app.use('/api/goals', goalRoutes);
app.use('/api/projects', projectRoutes);
app.use('/api/ideas', ideaRoutes);
app.use('/api/tasks/:taskId/sessions', sessionRoutes);
app.use('/api/tasks', taskRoutes);
app.use('/api/calendar', calendarRoutes);

app.get('/health', (req, res) => {
  res.json({
    status: 'OK',
    version: version,
    timestamp: new Date().toISOString(),
  });
});

app.use(errorHandler);

export default app;
