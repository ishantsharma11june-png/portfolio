const express = require('express');
const fs = require('fs');
const path = require('path');
const multer = require('multer');
const crypto = require('crypto');

const app = express();
const PORT = process.env.PORT || 3000;
const DATA_FILE = path.join(__dirname, 'data', 'portfolio.json');
const UPLOADS_DIR = path.join(__dirname, 'uploads');
const ADMIN_PASSWORD = process.env.PORTFOLIO_ADMIN_PASSWORD || 'ishant2611';
const ADMIN_COOKIE = 'portfolio_admin_session';

app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true }));
app.use('/uploads', express.static(UPLOADS_DIR));
app.use(express.static(path.join(__dirname, 'public')));

const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, UPLOADS_DIR);
  },
  filename: (req, file, cb) => {
    const timestamp = Date.now();
    const ext = path.extname(file.originalname) || '.png';
    cb(null, `profile-${timestamp}${ext}`);
  }
});

const upload = multer({
  storage,
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    if (file.mimetype.startsWith('image/')) {
      cb(null, true);
    } else {
      cb(new Error('Only image files are allowed for profile pictures.'));
    }
  }
});

function parseList(value) {
  if (Array.isArray(value)) {
    return value.map((item) => String(item).trim()).filter(Boolean);
  }

  if (!value) {
    return [];
  }

  return String(value)
    .split(/[\n,]/)
    .map((item) => item.trim())
    .filter(Boolean);
}

const defaultPortfolio = {
  profile: {
    name: 'Your Name',
    title: 'Full Stack Developer',
    bio: 'I design and build polished digital experiences with a focus on performance, accessibility, and user value.',
    location: 'Your City',
    email: 'you@example.com',
    linkedin: 'https://www.linkedin.com/in/yourname',
    github: 'https://github.com/yourname',
    profileImage: '/uploads/default-avatar.svg'
  },
  skills: ['Python', 'SQL', 'Power BI', 'Excel'],
  certifications: ['Google Data Analytics Certificate', 'SQL for Data Analysis'],
  projects: [
    {
      id: 'project-1',
      title: 'Portfolio Website',
      description: 'A modern portfolio website built to showcase work, skills, and contact details in a clean, responsive design.',
      technologies: ['HTML', 'CSS', 'JavaScript', 'Node.js'],
      demoUrl: 'https://example.com',
      repoUrl: 'https://github.com/yourname/portfolio'
    },
    {
      id: 'project-2',
      title: 'Business Dashboard',
      description: 'A clean dashboard built to track metrics, analytics, and business performance in one interface.',
      technologies: ['React', 'Chart.js', 'Node.js'],
      demoUrl: 'https://example.com',
      repoUrl: 'https://github.com/yourname/dashboard'
    }
  ]
};

function ensureDataFile() {
  if (!fs.existsSync(DATA_FILE)) {
    fs.mkdirSync(path.dirname(DATA_FILE), { recursive: true });
    fs.writeFileSync(DATA_FILE, JSON.stringify(defaultPortfolio, null, 2));
  }
}

function readPortfolio() {
  ensureDataFile();
  const raw = fs.readFileSync(DATA_FILE, 'utf8');
  try {
    return JSON.parse(raw);
  } catch (error) {
    return { ...defaultPortfolio };
  }
}

function writePortfolio(data) {
  fs.writeFileSync(DATA_FILE, JSON.stringify(data, null, 2));
}

function generateId(prefix) {
  return `${prefix}-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function isAdminRequest(req) {
  const cookieValue = req.cookies && req.cookies[ADMIN_COOKIE];
  return cookieValue === 'authenticated';
}

function setAdminCookie(res) {
  res.cookie(ADMIN_COOKIE, 'authenticated', {
    httpOnly: true,
    sameSite: 'lax',
    secure: false,
    maxAge: 1000 * 60 * 60 * 8,
    path: '/'
  });
}

function clearAdminCookie(res) {
  res.clearCookie(ADMIN_COOKIE, { path: '/' });
}

app.use((req, res, next) => {
  const rawCookie = req.headers.cookie || '';
  const cookieMatch = rawCookie.match(new RegExp(`${ADMIN_COOKIE}=([^;]+)`));
  const cookieValue = cookieMatch ? cookieMatch[1] : null;

  req.cookies = req.cookies || {};
  if (cookieValue) {
    req.cookies[ADMIN_COOKIE] = cookieValue;
  }

  next();
});

app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', message: 'Portfolio API is running.' });
});

app.get('/api/admin/session', (req, res) => {
  res.json({ isAdmin: isAdminRequest(req) });
});

app.post('/api/admin/login', (req, res) => {
  const { password } = req.body || {};

  if (!password || password !== ADMIN_PASSWORD) {
    return res.status(401).json({ success: false, message: 'Invalid admin password.' });
  }

  setAdminCookie(res);
  res.json({ success: true, message: 'Admin access granted.' });
});

app.post('/api/admin/logout', (req, res) => {
  clearAdminCookie(res);
  res.json({ success: true, message: 'Logged out.' });
});

app.get('/api/portfolio', (req, res) => {
  const portfolio = readPortfolio();
  res.json(portfolio);
});

app.put('/api/profile', (req, res) => {
  if (!isAdminRequest(req)) {
    return res.status(401).json({ success: false, message: 'Admin access required.' });
  }
  const portfolio = readPortfolio();
  const { name, title, bio, location, email, linkedin, github, skills, certifications } = req.body;

  portfolio.profile = {
    ...portfolio.profile,
    name: name || portfolio.profile.name,
    title: title || portfolio.profile.title,
    bio: bio || portfolio.profile.bio,
    location: location || portfolio.profile.location,
    email: email || portfolio.profile.email,
    linkedin: linkedin || portfolio.profile.linkedin,
    github: github || portfolio.profile.github
  };

  portfolio.skills = skills !== undefined ? parseList(skills) : (portfolio.skills || []);
  portfolio.certifications = certifications !== undefined ? parseList(certifications) : (portfolio.certifications || []);

  writePortfolio(portfolio);
  res.json({ success: true, profile: portfolio.profile, skills: portfolio.skills, certifications: portfolio.certifications });
});

app.post('/api/profile/image', upload.single('profileImage'), (req, res) => {
  if (!isAdminRequest(req)) {
    return res.status(401).json({ success: false, message: 'Admin access required.' });
  }

  const portfolio = readPortfolio();

  if (!req.file) {
    return res.status(400).json({ success: false, message: 'No image file uploaded.' });
  }

  portfolio.profile.profileImage = `/uploads/${req.file.filename}`;
  writePortfolio(portfolio);

  res.json({ success: true, profileImage: portfolio.profile.profileImage });
});

app.post('/api/projects', (req, res) => {
  if (!isAdminRequest(req)) {
    return res.status(401).json({ success: false, message: 'Admin access required.' });
  }

  const portfolio = readPortfolio();
  const { title, description, technologies, demoUrl, repoUrl } = req.body;

  if (!title || !description) {
    return res.status(400).json({ success: false, message: 'Title and description are required.' });
  }

  const newProject = {
    id: generateId('project'),
    title,
    description,
    technologies: Array.isArray(technologies) ? technologies : (technologies || '').split(',').map((item) => item.trim()).filter(Boolean),
    demoUrl: demoUrl || '',
    repoUrl: repoUrl || ''
  };

  portfolio.projects.unshift(newProject);
  writePortfolio(portfolio);

  res.status(201).json({ success: true, project: newProject });
});

app.put('/api/projects/:id', (req, res) => {
  if (!isAdminRequest(req)) {
    return res.status(401).json({ success: false, message: 'Admin access required.' });
  }

  const portfolio = readPortfolio();
  const project = portfolio.projects.find((item) => item.id === req.params.id);

  if (!project) {
    return res.status(404).json({ success: false, message: 'Project not found.' });
  }

  const { title, description, technologies, demoUrl, repoUrl } = req.body;

  project.title = title || project.title;
  project.description = description || project.description;
  project.technologies = Array.isArray(technologies)
    ? technologies
    : (technologies || project.technologies || '').split(',').map((item) => item.trim()).filter(Boolean);
  project.demoUrl = demoUrl !== undefined ? demoUrl : project.demoUrl;
  project.repoUrl = repoUrl !== undefined ? repoUrl : project.repoUrl;

  writePortfolio(portfolio);
  res.json({ success: true, project });
});

app.delete('/api/projects/:id', (req, res) => {
  if (!isAdminRequest(req)) {
    return res.status(401).json({ success: false, message: 'Admin access required.' });
  }

  const portfolio = readPortfolio();
  const beforeLength = portfolio.projects.length;
  portfolio.projects = portfolio.projects.filter((project) => project.id !== req.params.id);

  if (portfolio.projects.length === beforeLength) {
    return res.status(404).json({ success: false, message: 'Project not found.' });
  }

  writePortfolio(portfolio);
  res.json({ success: true, message: 'Project deleted.' });
});

app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

app.use((error, req, res, next) => {
  if (error instanceof multer.MulterError || error.message === 'Only image files are allowed for profile pictures.') {
    return res.status(400).json({ success: false, message: error.message || 'Upload error.' });
  }

  console.error(error);
  res.status(500).json({ success: false, message: 'Server error.' });
});

app.listen(PORT, () => {
  console.log(`Portfolio app is running at http://localhost:${PORT}`);
});
