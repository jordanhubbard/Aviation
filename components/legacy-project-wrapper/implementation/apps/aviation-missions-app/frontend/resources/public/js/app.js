// Aviation Mission Management - Pure JavaScript Frontend
// Modern ES6+ implementation with clean architecture

class AviationMissionApp {
    static explanationQuestion() {
        return 'Explain this mission and its suitability using the supplied objectives and requirements.';
    }

    constructor() {
        this.apiBaseUrl = '';
        this.missions = [];
        this.filteredMissions = [];
        this.submissions = [];
        this.submissionsError = null;
        this.missionUpdates = [];
        this.missionUpdatesError = null;
        this.isAdmin = false;
        this.filters = {
            search: '',
            category: 'all',
            difficulty: 'all',
            pilot_experience: 'all'
        };
        this.isLoading = true;
        this.error = null;

        console.log('🚀 Aviation Mission App initializing...');
        this.init();
    }

    async init() {
        try {
            this.createAppStructure();
            this.bindEventListeners();
            await this.checkAdminStatus(); // Check if user is already logged in
            await this.loadMissions();
            await this.checkEditSuggestionNotifications();
            this.render();
            console.log('✅ Aviation Mission App initialized successfully');
        } catch (error) {
            console.error('❌ Failed to initialize app:', error);
            this.showError('Failed to initialize application');
        }
    }

    explanationContext() {
        const mission = document.querySelector('.mission-detail') ? this.explanationMission : null;
        return {
            application: 'Aviation Missions', decision: 'Mission suitability, objectives and completion requirements',
            filters: this.filters, matchingMissions: this.filteredMissions.length,
            mission: mission ? { id: mission.id, title: mission.title, category: mission.category,
                difficulty: mission.difficulty, pilot_experience: mission.pilot_experience,
                description: mission.description?.slice(0, 2500), route: mission.route } : null,
            displayedBrief: document.querySelector('.mission-detail')?.innerText.slice(0, 2500),
        };
    }

    createAppStructure() {
        const app = document.getElementById('app');
        if (!app) {
            throw new Error('App container not found');
        }

        app.innerHTML = `
            <div class="app-container">
                <header class="app-header">
                    <div class="header-content">
                        <div class="header-text">
                            <h1>✈️ Aviation Mission Management</h1>
                            <p>Manage and track aviation missions</p>
                        </div>
                        <div class="header-actions">
                            <button class="btn btn-primary" onclick="app.showNewMissionForm()">Create Mission</button>
                            <button class="btn btn-secondary" onclick="app.showAdminLogin()">Admin Login</button>
                        </div>
                    </div>
                </header>

                <div class="admin-dashboard" id="adminDashboard" style="display: none;"></div>

                <div class="filters-panel" id="filtersPanel" style="display: none;">
                    <div class="search-container">
                        <input type="text" id="searchInput" placeholder="Search missions by title, description, or route..." />
                    </div>
                    <div class="filter-container">
                        <label>Category:</label>
                        <select id="categoryFilter">
                            <option value="all">All Categories</option>
                        </select>
                    </div>
                    <div class="filter-container">
                        <label>Difficulty:</label>
                        <select id="difficultyFilter">
                            <option value="all">All Difficulties</option>
                            <option value="1">1 - Easy</option>
                            <option value="2">2 - Medium</option>
                            <option value="3">3 - Hard</option>
                            <option value="4">4 - Hard</option>
                            <option value="5">5 - Hard</option>
                            <option value="6">6 - Expert</option>
                            <option value="7">7 - Expert</option>
                            <option value="8">8 - Expert</option>
                            <option value="9">9 - Expert</option>
                        </select>
                    </div>
                    <div class="filter-container">
                        <label>Pilot Experience:</label>
                        <select id="experienceFilter">
                            <option value="all">All Experience Levels</option>
                        </select>
                    </div>
                    <button type="button" class="fab" aria-label="Create Mission from filters" onclick="app.showNewMissionForm()">
                        <span class="fab-icon" aria-hidden="true">✈️</span>
                        <span class="fab-label">Create Mission</span>
                    </button>
                </div>

                <div class="content-area" id="contentArea">
                    <div class="loading-indicator" id="loadingIndicator">
                        <div class="spinner"></div>
                        <p>Loading missions...</p>
                    </div>

                    <div class="error-display" id="errorDisplay" style="display: none;">
                        <h3>Error</h3>
                        <p id="errorMessage"></p>
                        <button id="retryBtn" class="btn btn-secondary">Retry</button>
                    </div>

                    <div class="missions-grid" id="missionsGrid" style="display: none;"></div>
                </div>

                <!-- Success sentinel for testing -->
                <div id="app-loaded-sentinel" style="position: fixed; top: -1000px; left: -1000px; opacity: 0; pointer-events: none;">
                    <!-- AVIATION_MISSIONS_APP_FULLY_LOADED -->
                </div>
            </div>
        `;
    }

    bindEventListeners() {
        // Search input
        const searchInput = document.getElementById('searchInput');
        searchInput.addEventListener('input', this.debounce((e) => {
            this.filters.search = e.target.value;
            this.filterMissions();
        }, 300));

        // Filter dropdowns
        const categoryFilter = document.getElementById('categoryFilter');
        categoryFilter.addEventListener('change', (e) => {
            this.filters.category = e.target.value;
            this.filterMissions();
        });

        const difficultyFilter = document.getElementById('difficultyFilter');
        difficultyFilter.addEventListener('change', (e) => {
            this.filters.difficulty = e.target.value;
            this.filterMissions();
        });

        const experienceFilter = document.getElementById('experienceFilter');
        experienceFilter.addEventListener('change', (e) => {
            this.filters.pilot_experience = e.target.value;
            this.filterMissions();
        });

        // Remove old button listeners since we're using FAB now

        const retryBtn = document.getElementById('retryBtn');
        retryBtn.addEventListener('click', () => this.loadMissions());
    }

    async loadMissions() {
        console.log('📡 Loading missions from API...');
        this.isLoading = true;
        this.error = null;
        this.updateLoadingState();

        try {
            const response = await fetch(`${this.apiBaseUrl}/missions`);

            if (!response.ok) {
                throw new Error(`HTTP ${response.status}: ${response.statusText}`);
            }

            const data = await response.json();
            this.missions = data.missions || [];
            this.filteredMissions = [...this.missions];
            this.isLoading = false;

            console.log(`✅ Loaded ${this.missions.length} missions`);
            this.populateFilterOptions();
            this.render();

        } catch (error) {
            console.error('❌ Failed to load missions:', error);
            this.isLoading = false;
            this.error = error.message;
            this.updateLoadingState();
        }
    }

    async loadSubmissions() {
        const token = this.getAdminToken();
        if (!token) {
            this.submissions = [];
            this.submissionsError = null;
            this.renderAdminDashboard();
            return;
        }

        try {
            const response = await fetch(`${this.apiBaseUrl}/submissions`, {
                headers: {
                    'Authorization': `Bearer ${token}`
                }
            });

            if (!response.ok) {
                throw new Error(`HTTP ${response.status}: ${response.statusText}`);
            }

            const data = await response.json();
            this.submissions = data.submissions || [];
            this.submissionsError = null;
            this.renderAdminDashboard();
        } catch (error) {
            console.error('❌ Failed to load submissions:', error);
            this.submissions = [];
            this.submissionsError = error.message;
            this.renderAdminDashboard();
        }
    }

    async loadMissionUpdates() {
        const token = this.getAdminToken();
        if (!token) {
            this.missionUpdates = [];
            this.missionUpdatesError = null;
            this.renderAdminDashboard();
            return;
        }

        try {
            const response = await fetch(`${this.apiBaseUrl}/updates`, {
                headers: {
                    'Authorization': `Bearer ${token}`
                }
            });

            if (!response.ok) {
                throw new Error(`HTTP ${response.status}: ${response.statusText}`);
            }

            const data = await response.json();
            this.missionUpdates = data.updates || [];
            this.missionUpdatesError = null;
            this.renderAdminDashboard();
        } catch (error) {
            console.error('❌ Failed to load mission updates:', error);
            this.missionUpdates = [];
            this.missionUpdatesError = error.message;
            this.renderAdminDashboard();
        }
    }

    populateFilterOptions() {
        // Populate category filter
        const categories = [...new Set(this.missions.map(m => m.category).filter(Boolean))].sort();
        const categoryFilter = document.getElementById('categoryFilter');
        categories.forEach(category => {
            const option = document.createElement('option');
            option.value = category;
            option.textContent = category;
            categoryFilter.appendChild(option);
        });

        // Populate difficulty filter with only existing levels
        const difficulties = [...new Set(this.missions.map(m => m.difficulty).filter(d => d != null))].sort((a, b) => a - b);
        const difficultyFilter = document.getElementById('difficultyFilter');
        // Clear existing options except "All Difficulties"
        difficultyFilter.innerHTML = '<option value="all">All Difficulties</option>';
        difficulties.forEach(difficulty => {
            const option = document.createElement('option');
            option.value = difficulty;
            option.textContent = `${difficulty} - ${this.getDifficultyLabel(difficulty)}`;
            difficultyFilter.appendChild(option);
        });

        // Populate experience filter
        const experiences = [...new Set(this.missions.map(m => m.pilot_experience).filter(Boolean))].sort();
        const experienceFilter = document.getElementById('experienceFilter');
        experiences.forEach(experience => {
            const option = document.createElement('option');
            option.value = experience;
            option.textContent = experience;
            experienceFilter.appendChild(option);
        });
    }

    filterMissions() {
        console.log('🔍 Filtering missions with:', this.filters);

        this.filteredMissions = this.missions.filter(mission => {
            // Category filter
            if (this.filters.category !== 'all' && mission.category !== this.filters.category) {
                return false;
            }

            // Difficulty filter
            if (this.filters.difficulty !== 'all' && String(mission.difficulty) !== this.filters.difficulty) {
                return false;
            }

            // Pilot experience filter
            if (this.filters.pilot_experience !== 'all' && mission.pilot_experience !== this.filters.pilot_experience) {
                return false;
            }

            // Search filter
            if (this.filters.search) {
                const searchTerm = this.filters.search.toLowerCase();
                const titleMatch = mission.title && mission.title.toLowerCase().includes(searchTerm);
                const descMatch = mission.mission_description && mission.mission_description.toLowerCase().includes(searchTerm);
                const objMatch = mission.objective && mission.objective.toLowerCase().includes(searchTerm);
                const routeMatch = mission.route && mission.route.toLowerCase().includes(searchTerm);
                const categoryMatch = mission.category && mission.category.toLowerCase().includes(searchTerm);

                if (!titleMatch && !descMatch && !objMatch && !routeMatch && !categoryMatch) {
                    return false;
                }
            }

            return true;
        });

        console.log(`📊 Filtered to ${this.filteredMissions.length} missions`);
        this.renderMissions();
    }

    updateLoadingState() {
        const loadingIndicator = document.getElementById('loadingIndicator');
        const errorDisplay = document.getElementById('errorDisplay');
        const missionsGrid = document.getElementById('missionsGrid');
        const filtersPanel = document.getElementById('filtersPanel');

        if (this.isLoading) {
            loadingIndicator.style.display = 'flex';
            errorDisplay.style.display = 'none';
            missionsGrid.style.display = 'none';
            filtersPanel.style.display = 'none';
        } else if (this.error) {
            loadingIndicator.style.display = 'none';
            errorDisplay.style.display = 'block';
            missionsGrid.style.display = 'none';
            filtersPanel.style.display = 'none';
            document.getElementById('errorMessage').textContent = this.error;
        } else {
            loadingIndicator.style.display = 'none';
            errorDisplay.style.display = 'none';
            missionsGrid.style.display = 'grid';
            filtersPanel.style.display = 'flex';
        }
    }

    render() {
        this.updateLoadingState();

        if (!this.isLoading && !this.error) {
            this.renderMissions();
        }
    }

    renderMissions() {
        const missionsGrid = document.getElementById('missionsGrid');

        if (this.filteredMissions.length === 0) {
            missionsGrid.innerHTML = `
                <div class="empty-state">
                    <p>No missions found matching your criteria.</p>
                </div>
            `;
            return;
        }

        const missionsHTML = this.filteredMissions.map(mission => this.renderMissionCard(mission)).join('');
        missionsGrid.innerHTML = missionsHTML;
    }

    renderMissionCard(mission) {
        const difficultyLevel = mission.difficulty || 1;
        const challenges = this.analyzeMissionChallenges(mission);
        const experienceLevel = this.formatExperienceLevel(mission.pilot_experience);

        return `
            <div class="mission-card" data-mission-id="${mission.id}" onclick="app.viewMission(${mission.id})">
                <!-- Mission Header -->
                <div class="mission-header">
                    <h3 class="mission-title">${this.escapeHtml(mission.title)}</h3>
                    <div class="mission-meta">
                        <span class="category-badge">${this.escapeHtml(mission.category)}</span>
                        <span class="difficulty-badge badge-difficulty-${difficultyLevel}">
                            ${this.getDifficultyLabel(difficultyLevel)}
                        </span>
                        <span class="experience-badge">${experienceLevel}</span>
                    </div>
                </div>

                <!-- Mission Content -->
                <div class="mission-content">
                    <div class="mission-data-grid">
                        <span class="mission-data-label">ROUTE:</span>
                        <span class="mission-data-value">${this.escapeHtml(mission.route || 'See description')}</span>

                        <span class="mission-data-label">OBJECTIVE:</span>
                        <span class="mission-data-value">${this.escapeHtml(mission.objective || mission.mission_description)}</span>

                        <span class="mission-data-label">DESCRIPTION:</span>
                        <span class="mission-data-value">${this.escapeHtml(mission.mission_description)}</span>
                    </div>

                    ${challenges.length > 0 ? this.renderChallenges(challenges) : ''}

                    ${mission.notes ? `
                    <div class="mission-section">
                        <h4>Notes</h4>
                        <p>${this.escapeHtml(mission.notes)}</p>
                    </div>
                    ` : ''}

                    ${mission.special_challenges ? `
                    <div class="mission-section">
                        <h4>Special Challenges</h4>
                        <p>${this.escapeHtml(mission.special_challenges)}</p>
                    </div>
                    ` : ''}
                </div>

                <!-- Mission Footer -->
                <div class="mission-footer">
                    <div class="pilot-experience">MIN EXP: ${experienceLevel}</div>

                    <div class="mission-stats">
                        <button class="stat-item stat-button" onclick="event.stopPropagation(); app.viewComments(${mission.id})" title="View and add comments">
                            <span class="stat-icon">💬</span>
                            <span class="stat-count">${mission.comment_count || 0}</span>
                            <span class="stat-label">Comments</span>
                        </button>

                        <button class="stat-item stat-button" onclick="event.stopPropagation(); app.viewCompletions(${mission.id})" title="View completions and feedback">
                            <span class="stat-icon">✓</span>
                            <span class="stat-count">${mission.completion_count || 0}</span>
                            <span class="stat-label">Completed</span>
                        </button>

                        <button class="btn-mission primary" onclick="event.stopPropagation(); app.viewMission(${mission.id})">
                            BRIEF
                        </button>
                        <button class="btn-mission secondary" onclick="event.stopPropagation(); app.suggestEdit(${mission.id})" title="Suggest improvements to this mission">
                            ✏️ EDIT
                        </button>
                    </div>
                </div>
            </div>
        `;
    }

    analyzeMissionChallenges(mission) {
        const challenges = [];
        const description = (mission.mission_description || '').toLowerCase();
        const route = (mission.route || '').toLowerCase();
        const title = (mission.title || '').toLowerCase();
        const notes = (mission.notes || '').toLowerCase();
        const allText = `${description} ${route} ${title} ${notes}`;

        // High DA challenges
        if (allText.includes('density altitude') || allText.includes('high altitude') ||
            allText.includes('mountain') || allText.includes('sierra') ||
            allText.includes('truckee') || allText.includes('tahoe')) {
            challenges.push({ type: 'high-da', label: 'High DA' });
        }

        // Mountain Flying
        if ((allText.includes('mountain') && (allText.includes('flying') || allText.includes('terrain'))) ||
            allText.includes('sierra')) {
            challenges.push({ type: 'mountain-flying', label: 'Mountain Flying' });
        }

        // Complex Airspace
        if (allText.includes('class b') || allText.includes('class c') ||
            allText.includes('bravo') || allText.includes('charlie') ||
            allText.includes('clearance') || allText.includes('atc')) {
            challenges.push({ type: 'complex-airspace', label: 'Complex Airspace' });
        }

        // Short Runway
        if (allText.includes('short') || allText.includes('0q5') ||
            allText.includes('shelter cove')) {
            challenges.push({ type: 'short-runway', label: 'Short Runway' });
        }

        // Time Restrictions
        if (allText.includes('time') || allText.includes('morning departure') ||
            allText.includes('afternoon') || allText.includes('busy')) {
            challenges.push({ type: 'time-restrictions', label: 'Time Restrictions' });
        }

        return challenges;
    }

    renderChallenges(challenges) {
        return `
            <div class="challenges-section">
                <h4>FLIGHT CHALLENGES</h4>
                <div class="challenges-grid">
                    ${challenges.map(challenge => `
                        <div class="challenge-item">
                            <span class="challenge-icon">⚠</span>
                            <span class="challenge-label">${challenge.label}</span>
                        </div>
                    `).join('')}
                </div>
            </div>
        `;
    }

    renderAdminDashboard() {
        const dashboard = document.getElementById('adminDashboard');
        if (!dashboard) return;

        if (!this.isAdmin) {
            dashboard.style.display = 'none';
            dashboard.innerHTML = '';
            return;
        }

        const pendingSubmissions = this.submissions.filter(submission => submission.status === 'pending');
        const pendingUpdates = this.missionUpdates.filter(update => update.status === 'pending');
        const pendingCount = pendingSubmissions.length + pendingUpdates.length;

        dashboard.style.display = 'block';
        dashboard.innerHTML = `
            <div class="admin-header">
                <h2>Admin Dashboard</h2>
                <span class="badge">${pendingCount} Pending</span>
            </div>
            <div class="admin-sections">
                <div class="admin-section">
                    <h3>Pending Mission Submissions</h3>
                    ${this.submissionsError ? `
                        <div class="empty-message">Failed to load submissions: ${this.escapeHtml(this.submissionsError)}</div>
                    ` : pendingSubmissions.length === 0 ? `
                        <div class="empty-message">No pending submissions.</div>
                    ` : `
                        <div class="submissions-list">
                            ${pendingSubmissions.map(submission => this.renderSubmissionCard(submission)).join('')}
                        </div>
                    `}
                </div>
                <div class="admin-section">
                    <h3>Pending Mission Edit Suggestions</h3>
                    ${this.missionUpdatesError ? `
                        <div class="empty-message">Failed to load updates: ${this.escapeHtml(this.missionUpdatesError)}</div>
                    ` : pendingUpdates.length === 0 ? `
                        <div class="empty-message">No pending edit suggestions.</div>
                    ` : `
                        <div class="submissions-list">
                            ${pendingUpdates.map(update => this.renderUpdateCard(update)).join('')}
                        </div>
                    `}
                </div>
            </div>
        `;
    }

    renderSubmissionCard(submission) {
        const submittedAt = this.formatDate(submission.created_at);
        const submitterEmail = submission.submitter_email
            ? ` (${this.escapeHtml(submission.submitter_email)})`
            : '';

        return `
            <div class="submission-card">
                <h4>${this.escapeHtml(submission.title)}</h4>
                <p><strong>Route:</strong> ${this.escapeHtml(submission.route || 'Not provided')}</p>
                <p><strong>Category:</strong> ${this.escapeHtml(submission.category)} · <strong>Difficulty:</strong> ${submission.difficulty}</p>
                <p><strong>Objective:</strong> ${this.escapeHtml(submission.objective)}</p>
                <p><strong>Description:</strong> ${this.escapeHtml(submission.mission_description)}</p>
                <p><strong>Submitted by:</strong> ${this.escapeHtml(submission.submitter_name || 'Unknown')}${submitterEmail}</p>
                <p><strong>Submitted:</strong> ${submittedAt}</p>
                <div class="submission-actions">
                    <button class="btn btn-primary btn-sm" onclick="app.approveSubmission(${submission.id})">Approve</button>
                    <button class="btn btn-danger btn-sm" onclick="app.rejectSubmission(${submission.id})">Reject</button>
                </div>
            </div>
        `;
    }

    renderUpdateCard(update) {
        const submittedAt = this.formatDate(update.created_at);
        const submitterEmail = update.submitter_email
            ? ` (${this.escapeHtml(update.submitter_email)})`
            : '';
        const originalMission = this.getOriginalMissionForUpdate(update);
        const missionTitle = originalMission?.title || update.original_title || update.title || 'Mission';

        return `
            <div class="submission-card update-card">
                <h4>${this.escapeHtml(missionTitle)}</h4>
                <p><strong>Submitted by:</strong> ${this.escapeHtml(update.submitter_name || 'Unknown')}${submitterEmail}</p>
                <p><strong>Submitted:</strong> ${submittedAt}</p>
                <div class="update-diff">
                    <h5>Proposed Changes</h5>
                    ${this.renderUpdateDiff(update, originalMission)}
                </div>
                <div class="submission-actions">
                    <button class="btn btn-primary btn-sm" onclick="app.approveMissionUpdate(${update.id})">Approve</button>
                    <button class="btn btn-danger btn-sm" onclick="app.rejectMissionUpdate(${update.id})">Reject</button>
                </div>
            </div>
        `;
    }

    renderUpdateDiff(update, originalMission) {
        const original = originalMission || this.buildOriginalMissionFromUpdate(update);
        const fields = [
            { key: 'title', label: 'Title' },
            { key: 'category', label: 'Category' },
            { key: 'difficulty', label: 'Difficulty' },
            { key: 'route', label: 'Route' },
            { key: 'suggested_route', label: 'Suggested Route' },
            { key: 'pilot_experience', label: 'Pilot Experience' },
            { key: 'objective', label: 'Objective' },
            { key: 'mission_description', label: 'Description' },
            { key: 'why_description', label: 'Why Description' },
            { key: 'special_challenges', label: 'Special Challenges' },
            { key: 'notes', label: 'Notes' }
        ];

        const diffs = fields
            .map(field => {
                const originalValue = original ? original[field.key] : null;
                const proposedValue = update[field.key];
                const normalizedOriginal = this.normalizeDiffValue(originalValue);
                const normalizedProposed = this.normalizeDiffValue(proposedValue);

                if (normalizedOriginal === normalizedProposed) {
                    return null;
                }

                return {
                    label: field.label,
                    original: this.formatUpdateValue(originalValue),
                    proposed: this.formatUpdateValue(proposedValue)
                };
            })
            .filter(Boolean);

        if (diffs.length === 0) {
            return '<div class="empty-message">No changes detected.</div>';
        }

        return `
            <ul class="update-diff-list">
                ${diffs.map(diff => `
                    <li class="update-diff-item">
                        <div class="update-diff-label">${this.escapeHtml(diff.label)}</div>
                        <div class="update-diff-values">
                            <span class="update-diff-original">Original: ${this.escapeHtml(diff.original)}</span>
                            <span class="update-diff-proposed">Suggested: ${this.escapeHtml(diff.proposed)}</span>
                        </div>
                    </li>
                `).join('')}
            </ul>
        `;
    }

    buildOriginalMissionFromUpdate(update) {
        return {
            title: update.original_title,
            category: update.original_category,
            difficulty: update.original_difficulty,
            route: update.original_route,
            suggested_route: update.original_suggested_route,
            pilot_experience: update.original_pilot_experience,
            objective: update.original_objective,
            mission_description: update.original_mission_description,
            why_description: update.original_why_description,
            special_challenges: update.original_special_challenges,
            notes: update.original_notes
        };
    }

    getOriginalMissionForUpdate(update) {
        return this.missions.find(mission => mission.id === update.mission_id) || null;
    }

    normalizeDiffValue(value) {
        if (value === null || value === undefined) return '';
        return String(value).trim();
    }

    formatUpdateValue(value) {
        if (value === null || value === undefined || value === '') {
            return 'Not provided';
        }
        return String(value);
    }

    async approveSubmission(id) {
        if (!confirm('Approve this mission submission and publish it?')) {
            return;
        }

        const token = this.getAdminToken();
        if (!token) {
            alert('Admin authentication required.');
            return;
        }

        try {
            const response = await fetch(`${this.apiBaseUrl}/submissions/${id}/approve`, {
                method: 'PUT',
                headers: {
                    'Authorization': `Bearer ${token}`
                }
            });

            if (!response.ok) {
                let errorMessage = `Failed to approve submission (${response.status})`;
                try {
                    const errorData = await response.json();
                    if (errorData.error) {
                        errorMessage = errorData.error;
                    }
                } catch (e) {
                    errorMessage = `Failed to approve submission: ${response.statusText}`;
                }
                throw new Error(errorMessage);
            }

            await this.loadSubmissions();
            await this.loadMissions();
            alert('Submission approved and mission created.');
        } catch (error) {
            console.error('❌ Failed to approve submission:', error);
            alert('Failed to approve submission:\n\n' + error.message);
        }
    }

    async rejectSubmission(id) {
        if (!confirm('Reject this mission submission?')) {
            return;
        }

        const token = this.getAdminToken();
        if (!token) {
            alert('Admin authentication required.');
            return;
        }

        try {
            const response = await fetch(`${this.apiBaseUrl}/submissions/${id}/reject`, {
                method: 'PUT',
                headers: {
                    'Authorization': `Bearer ${token}`
                }
            });

            if (!response.ok) {
                let errorMessage = `Failed to reject submission (${response.status})`;
                try {
                    const errorData = await response.json();
                    if (errorData.error) {
                        errorMessage = errorData.error;
                    }
                } catch (e) {
                    errorMessage = `Failed to reject submission: ${response.statusText}`;
                }
                throw new Error(errorMessage);
            }

            await this.loadSubmissions();
            alert('Submission rejected.');
        } catch (error) {
            console.error('❌ Failed to reject submission:', error);
            alert('Failed to reject submission:\n\n' + error.message);
        }
    }

    async approveMissionUpdate(id) {
        if (!confirm('Approve this edit suggestion and update the mission?')) {
            return;
        }

        const token = this.getAdminToken();
        if (!token) {
            alert('Admin authentication required.');
            return;
        }

        try {
            const response = await fetch(`${this.apiBaseUrl}/updates/${id}/approve`, {
                method: 'PUT',
                headers: {
                    'Authorization': `Bearer ${token}`
                }
            });

            if (!response.ok) {
                let errorMessage = `Failed to approve update (${response.status})`;
                try {
                    const errorData = await response.json();
                    if (errorData.error) {
                        errorMessage = errorData.error;
                    }
                } catch (e) {
                    errorMessage = `Failed to approve update: ${response.statusText}`;
                }
                throw new Error(errorMessage);
            }

            await this.loadMissionUpdates();
            await this.loadMissions();
            alert('Edit suggestion approved and mission updated.');
        } catch (error) {
            console.error('❌ Failed to approve update:', error);
            alert('Failed to approve update:\n\n' + error.message);
        }
    }

    async rejectMissionUpdate(id) {
        const adminNotes = prompt('Optional: Add a rejection note for the submitter.', '');
        if (adminNotes === null) {
            return;
        }

        if (!confirm('Reject this edit suggestion?')) {
            return;
        }

        const token = this.getAdminToken();
        if (!token) {
            alert('Admin authentication required.');
            return;
        }

        try {
            const response = await fetch(`${this.apiBaseUrl}/updates/${id}/reject`, {
                method: 'PUT',
                headers: {
                    'Authorization': `Bearer ${token}`,
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify({
                    admin_notes: this.normalizeField(adminNotes)
                })
            });

            if (!response.ok) {
                let errorMessage = `Failed to reject update (${response.status})`;
                try {
                    const errorData = await response.json();
                    if (errorData.error) {
                        errorMessage = errorData.error;
                    }
                } catch (e) {
                    errorMessage = `Failed to reject update: ${response.statusText}`;
                }
                throw new Error(errorMessage);
            }

            await this.loadMissionUpdates();
            alert('Edit suggestion rejected.');
        } catch (error) {
            console.error('❌ Failed to reject update:', error);
            alert('Failed to reject update:\n\n' + error.message);
        }
    }

    getDifficultyLabel(level) {
        if (level <= 1) return 'EASY';
        if (level <= 2) return 'MEDIUM';
        if (level <= 5) return 'HARD';
        return 'EXPERT';
    }

    formatExperienceLevel(experience) {
        if (!experience) return 'STUDENT';
        const exp = experience.toLowerCase();
        if (exp.includes('beginner')) return 'STUDENT';
        if (exp.includes('intermediate')) return 'PRIVATE';
        if (exp.includes('advanced')) return 'COMMERCIAL';
        return 'STUDENT';
    }

    formatDate(dateString) {
        if (!dateString) return 'Unknown';
        try {
            return new Date(dateString).toLocaleDateString();
        } catch (error) {
            return 'Invalid Date';
        }
    }

    escapeHtml(text) {
        if (!text) return '';
        const div = document.createElement('div');
        div.textContent = text;
        return div.innerHTML;
    }

    /**
     * Debounce utility - delays function execution until after wait milliseconds
     * have elapsed since the last time it was invoked.
     * @param {Function} func - The function to debounce
     * @param {number} wait - The number of milliseconds to delay
     * @returns {Function} - The debounced function
     */
    debounce(func, wait) {
        let timeout;
        return (...args) => {
            clearTimeout(timeout);
            timeout = setTimeout(() => func.apply(this, args), wait);
        };
    }

    getAdminToken() {
        return localStorage.getItem('admin_token');
    }

    normalizeField(value) {
        if (value === null || value === undefined) return null;
        const trimmed = String(value).trim();
        return trimmed.length > 0 ? trimmed : null;
    }

    normalizeWaypoints(value) {
        const normalized = this.normalizeField(value);
        if (!normalized) return null;
        return normalized.toUpperCase().replace(/\s+/g, ' ');
    }

    isValidRoute(route) {
        if (!route) return false;
        const trimmed = route.trim();
        const routePattern = /^\s*[A-Za-z]{4}\s*(->|→|-)\s*[A-Za-z]{4}\s*$/;
        if (routePattern.test(trimmed)) return true;
        const codes = trimmed.toUpperCase().match(/[A-Z]{4}/g);
        return codes && codes.length >= 2;
    }

    findInvalidWaypoints(suggestedRoute) {
        if (!suggestedRoute) return [];
        const waypoints = suggestedRoute.trim().toUpperCase().split(/\s+/).filter(Boolean);
        return waypoints.filter(waypoint => !/^[A-Z]{4}$/.test(waypoint));
    }

    validateMissionSubmission(mission) {
        const validCategories = ['Training', 'Proficiency', 'Cross-Country', 'Emergency'];

        if (!mission.title) return 'Mission title is required';
        if (!mission.category) return 'Category is required';
        if (!validCategories.includes(mission.category)) {
            return 'Category must be Training, Proficiency, Cross-Country, or Emergency';
        }
        if (!Number.isInteger(mission.difficulty)) return 'Difficulty is required';
        if (mission.difficulty < 1 || mission.difficulty > 10) {
            return 'Difficulty must be between 1 and 10';
        }
        if (!mission.objective) return 'Learning objective is required';
        if (!mission.mission_description) return 'Mission description is required';
        if (!mission.why_description) return 'Why this mission is required';
        if (!this.isValidRoute(mission.route)) return 'Route is required (format: KPAO -> KSFO)';
        if (!mission.submitter_name) return 'Your name is required to submit missions';

        const invalidWaypoints = this.findInvalidWaypoints(mission.suggested_route);
        if (invalidWaypoints.length > 0) {
            const suffix = invalidWaypoints.length > 1 ? 's' : '';
            return `Invalid waypoint code${suffix}: ${invalidWaypoints.join(', ')} (must be 4-letter ICAO codes)`;
        }

        return null;
    }

    getStoredEditSuggestions() {
        try {
            const stored = localStorage.getItem('mission_edit_suggestions');
            return stored ? JSON.parse(stored) : [];
        } catch (error) {
            return [];
        }
    }

    setStoredEditSuggestions(suggestions) {
        localStorage.setItem('mission_edit_suggestions', JSON.stringify(suggestions));
    }

    trackEditSuggestion(suggestion) {
        if (!suggestion?.id) return;
        const suggestions = this.getStoredEditSuggestions();
        const updatedSuggestions = suggestions.filter(item => item.id !== suggestion.id);
        updatedSuggestions.push({
            id: suggestion.id,
            mission_id: suggestion.mission_id,
            title: suggestion.title,
            status: suggestion.status || 'pending'
        });
        this.setStoredEditSuggestions(updatedSuggestions);
    }

    async checkEditSuggestionNotifications() {
        const suggestions = this.getStoredEditSuggestions();
        if (suggestions.length === 0) return;

        const remainingSuggestions = [];
        for (const suggestion of suggestions) {
            try {
                const response = await fetch(`${this.apiBaseUrl}/updates/${suggestion.id}/status`);
                if (!response.ok) {
                    remainingSuggestions.push(suggestion);
                    continue;
                }

                const data = await response.json();
                const status = data.status || 'pending';

                if (status === 'pending') {
                    remainingSuggestions.push({ ...suggestion, status });
                    continue;
                }

                const missionTitle = data.mission_title || suggestion.title || 'a mission';
                const decision = status === 'approved' ? 'approved' : 'rejected';
                const notes = data.admin_notes ? `\n\nAdmin notes: ${data.admin_notes}` : '';
                alert(`Edit suggestion for "${missionTitle}" was ${decision}.${notes}`);
            } catch (error) {
                remainingSuggestions.push(suggestion);
            }
        }

        this.setStoredEditSuggestions(remainingSuggestions);
    }

    showError(message) {
        this.error = message;
        this.render();
    }

    // Mission actions
    async viewMission(id) {
        console.log('👁️ View mission:', id);
        try {
            const response = await fetch(`${this.apiBaseUrl}/missions/${id}`);
            if (!response.ok) {
                throw new Error('Failed to fetch mission details');
            }
            const { mission } = await response.json();
            if (!mission || typeof mission !== 'object' || Array.isArray(mission)) {
                throw new Error('Invalid mission detail response');
            }
            this.showMissionDetailModal(mission);
        } catch (error) {
            console.error('Error fetching mission:', error);
            alert('Failed to load mission details. Please try again.');
        }
    }

    async viewComments(id) {
        console.log('💬 View comments for mission:', id);
        try {
            const response = await fetch(`${this.apiBaseUrl}/missions/${id}/comments`);
            if (!response.ok) {
                throw new Error('Failed to fetch comments');
            }
            const data = await response.json();
            this.showCommentsModal(id, data.comments || []);
        } catch (error) {
            console.error('Error fetching comments:', error);
            alert('Failed to load comments. Please try again.');
        }
    }

    async markCompleted(id) {
        console.log('✓ Mark mission completed:', id);
        const pilotName = prompt('Enter your name to mark this mission as completed:');
        if (!pilotName || pilotName.trim() === '') {
            return;
        }

        try {
            const response = await fetch(`${this.apiBaseUrl}/missions/${id}/completed`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify({
                    pilot_name: pilotName.trim(),
                    completion_date: new Date().toISOString().split('T')[0],
                    notes: ''
                })
            });

            if (!response.ok) {
                throw new Error('Failed to mark mission as completed');
            }

            alert(`Mission marked as completed! Great job, ${pilotName}!`);
            this.loadMissions(); // Refresh the mission list
            this.viewCompletions(id);
        } catch (error) {
            console.error('Error marking mission completed:', error);
            alert('Failed to mark mission as completed. Please try again.');
        }
    }

    async viewCompletions(id) {
        try {
            const response = await fetch(`${this.apiBaseUrl}/missions/${id}/completed`);
            if (!response.ok) throw new Error('Failed to fetch completions');
            const data = await response.json();
            this.showCompletionsModal(id, data.completions || []);
        } catch (error) {
            console.error('Error fetching completions:', error);
            alert('Failed to load completions. Please try again.');
        }
    }

    showCompletionsModal(missionId, completions) {
        document.querySelector('.modal-overlay')?.remove();
        const modal = document.createElement('div');
        modal.className = 'modal-overlay';
        modal.innerHTML = `
            <div class="modal-content">
                <div class="modal-header">
                    <h2>Completed missions and feedback</h2>
                    <button class="modal-close" onclick="this.closest('.modal-overlay').remove()">×</button>
                </div>
                <div class="modal-body">
                    <button class="btn-mission primary" onclick="app.markCompleted(${missionId})">Mark completed</button>
                    ${completions.length ? completions.map(completion => `
                        <section class="comment">
                            <h3>${this.escapeHtml(completion.pilot_name)} · ${this.escapeHtml(String(completion.completion_date).slice(0, 10))}</h3>
                            ${completion.notes ? `<p>${this.escapeHtml(completion.notes)}</p>` : ''}
                            ${(completion.feedback || []).map(item => `
                                <div class="comment">
                                    <strong>${this.escapeHtml(item.author_name)}</strong>
                                    <p>${this.escapeHtml(item.content)}</p>
                                </div>
                            `).join('')}
                            <form class="completion-feedback-form" data-completion-id="${completion.id}">
                                <label>Your name <input name="author_name" required maxlength="100"></label>
                                <label>Feedback <textarea name="content" required maxlength="5000" rows="3"></textarea></label>
                                <button type="submit" class="btn-mission primary">Post feedback</button>
                            </form>
                        </section>
                    `).join('') : '<p>No completions yet.</p>'}
                </div>
            </div>`;
        document.body.appendChild(modal);
        modal.addEventListener('click', event => { if (event.target === modal) modal.remove(); });
        modal.querySelectorAll('.completion-feedback-form').forEach(form => {
            form.addEventListener('submit', event => {
                event.preventDefault();
                this.submitCompletionFeedback(missionId, Number(form.dataset.completionId), form);
            });
        });
    }

    async submitCompletionFeedback(missionId, completionId, form) {
        const author_name = form.elements.author_name.value.trim();
        const content = form.elements.content.value.trim();
        if (!author_name || !content) return;
        const response = await fetch(`${this.apiBaseUrl}/missions/${missionId}/completed/${completionId}/feedback`, {
            method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ author_name, content })
        });
        if (!response.ok) {
            alert('Failed to post feedback. Please try again.');
            return;
        }
        this.viewCompletions(missionId);
    }

    showMissionDetailModal(mission) {
        this.explanationMission = mission;
        const modal = document.createElement('div');
        modal.className = 'modal-overlay';
        modal.innerHTML = `
            <div class="modal-content mission-detail-modal">
                <div class="modal-header">
                    <h2>${this.escapeHtml(mission.title)}</h2>
                    <button class="modal-close" onclick="this.closest('.modal-overlay').remove()">×</button>
                </div>
                <div class="modal-body">
                    <div class="mission-detail">
                        <p><strong>Category:</strong> ${this.escapeHtml(mission.category)}</p>
                        <p><strong>Difficulty:</strong> ${this.getDifficultyLabel(mission.difficulty || 1)}</p>
                        <p><strong>Route:</strong> ${this.escapeHtml(mission.route || 'See description')}</p>
                        <p><strong>Objective:</strong> ${this.escapeHtml(mission.objective || mission.mission_description)}</p>
                        ${mission.mission_description ? `<p><strong>Description:</strong> ${this.escapeHtml(mission.mission_description)}</p>` : ''}
                        ${mission.notes ? `<p><strong>Notes:</strong> ${this.escapeHtml(mission.notes)}</p>` : ''}
                        ${mission.special_challenges ? `<p><strong>Special Challenges:</strong> ${this.escapeHtml(mission.special_challenges)}</p>` : ''}
                    </div>
                </div>
            </div>
        `;
        const explanation = document.createElement('button');
        explanation.type = 'button';
        explanation.className = 'btn btn-secondary mission-explanation-action';
        explanation.textContent = 'Explain selected mission';
        explanation.addEventListener('click', () => {
            void window.AviationExplain.open(this.explanationContext(), AviationMissionApp.explanationQuestion());
        });
        modal.querySelector('.modal-body').prepend(explanation);
        const aviationData = document.createElement('aviation-data-panel');
        aviationData.textContent = 'Loading aviation data review…';
        aviationData.setAttribute('airports', (mission.route || '').match(/\b[A-Z0-9]{4}\b/g)?.join(' ') || '');
        modal.querySelector('.mission-detail').appendChild(aviationData);
        document.body.appendChild(modal);
        modal.addEventListener('click', (e) => {
            if (e.target === modal) {
                modal.remove();
            }
        });
    }

    showCommentsModal(missionId, comments) {
        const modal = document.createElement('div');
        modal.className = 'modal-overlay';
        
        const commentsHtml = comments.length > 0
            ? comments.map(c => `
                <div class="comment">
                    <div class="comment-author">${this.escapeHtml(c.author_name)}</div>
                    <div class="comment-content">${this.escapeHtml(c.content)}</div>
                    <div class="comment-date">${new Date(c.created_at).toLocaleDateString()}</div>
                </div>
            `).join('')
            : '<p class="no-comments">No comments yet. Be the first to comment!</p>';

        modal.innerHTML = `
            <div class="modal-content">
                <div class="modal-header">
                    <h2>💬 Comments</h2>
                    <button class="modal-close" onclick="this.closest('.modal-overlay').remove()">×</button>
                </div>
                <div class="modal-body">
                    <div class="comments-list">
                        ${commentsHtml}
                    </div>
                    <div class="add-comment">
                        <h3>Add a Comment</h3>
                        <input type="text" id="comment-author" placeholder="Your name" class="form-input">
                        <textarea id="comment-content" placeholder="Your comment..." class="form-textarea" rows="4"></textarea>
                        <button class="btn-mission primary" onclick="app.submitComment(${missionId})">Post Comment</button>
                    </div>
                </div>
            </div>
        `;
        document.body.appendChild(modal);
        modal.addEventListener('click', (e) => {
            if (e.target === modal) {
                modal.remove();
            }
        });
    }

    async submitComment(missionId) {
        const author = document.getElementById('comment-author')?.value.trim();
        const content = document.getElementById('comment-content')?.value.trim();

        if (!author || !content) {
            alert('Please fill in both name and comment fields.');
            return;
        }

        try {
            const response = await fetch(`${this.apiBaseUrl}/missions/${missionId}/comments`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify({
                    author_name: author,
                    content: content
                })
            });

            if (!response.ok) {
                throw new Error('Failed to post comment');
            }

            // Close modal and refresh
            document.querySelector('.modal-overlay')?.remove();
            alert('Comment posted successfully!');
            this.loadMissions(); // Refresh to show updated comment count
        } catch (error) {
            console.error('Error posting comment:', error);
            alert('Failed to post comment. Please try again.');
        }
    }

    async suggestEdit(id) {
        console.log('✏️ Suggest edit for mission:', id);
        
        // Find the mission
        const mission = this.missions.find(m => m.id === id);
        if (!mission) {
            alert('Mission not found');
            return;
        }

        const modal = document.createElement('div');
        modal.className = 'modal-overlay';
        modal.innerHTML = `
            <div class="modal-content mission-form-modal">
                <div class="modal-header">
                    <h2>✏️ Suggest Mission Edit</h2>
                    <button class="modal-close" onclick="this.closest('.modal-overlay').remove()">×</button>
                </div>
                <div class="modal-body">
                    <p class="muted">Suggest improvements to this mission. Your changes will be reviewed by admins before being applied.</p>
                    <form id="editSuggestionForm">
                        <div class="form-group">
                            <label for="edit-title">Mission Title</label>
                            <input type="text" id="edit-title" name="title" value="${this.escapeHtml(mission.title || '')}" maxlength="255">
                        </div>
                        <div class="form-group">
                            <label for="edit-category">Category</label>
                            <select id="edit-category" name="category">
                                <option value="Training" ${mission.category === 'Training' ? 'selected' : ''}>Training</option>
                                <option value="Proficiency" ${mission.category === 'Proficiency' ? 'selected' : ''}>Proficiency</option>
                                <option value="Cross-Country" ${mission.category === 'Cross-Country' ? 'selected' : ''}>Cross-Country</option>
                                <option value="Emergency" ${mission.category === 'Emergency' ? 'selected' : ''}>Emergency</option>
                            </select>
                        </div>
                        <div class="form-group">
                            <label for="edit-difficulty">Difficulty (1-10)</label>
                            <input type="number" id="edit-difficulty" name="difficulty" value="${mission.difficulty || 1}" min="1" max="10">
                        </div>
                        <div class="form-group">
                            <label for="edit-pilot-experience">Pilot Experience</label>
                            <select id="edit-pilot-experience" name="pilot_experience">
                                <option value="">Not specified</option>
                                <option value="Beginner (< 100 hours)" ${mission.pilot_experience === 'Beginner (< 100 hours)' ? 'selected' : ''}>Beginner (< 100 hours)</option>
                                <option value="Intermediate (100-500 hours)" ${mission.pilot_experience === 'Intermediate (100-500 hours)' ? 'selected' : ''}>Intermediate (100-500 hours)</option>
                                <option value="Advanced (500+ hours)" ${mission.pilot_experience === 'Advanced (500+ hours)' ? 'selected' : ''}>Advanced (500+ hours)</option>
                                <option value="CFI/CFII" ${mission.pilot_experience === 'CFI/CFII' ? 'selected' : ''}>CFI/CFII</option>
                            </select>
                        </div>
                        <div class="form-group">
                            <label for="edit-route">Route *</label>
                            <input type="text" id="edit-route" name="route" value="${this.escapeHtml(mission.route || '')}" placeholder="e.g., KPAO → KSFO" required>
                        </div>
                        <div class="form-group">
                            <label for="edit-suggested-route">Suggested Route Waypoints</label>
                            <input type="text" id="edit-suggested-route" name="suggested_route" value="${this.escapeHtml(mission.suggested_route || '')}" placeholder="KPAO KSFO KSQL">
                        </div>
                        <div class="form-group">
                            <label for="edit-objective">Learning Objective</label>
                            <textarea id="edit-objective" name="objective" rows="2">${this.escapeHtml(mission.objective || '')}</textarea>
                        </div>
                        <div class="form-group">
                            <label for="edit-description">Mission Description</label>
                            <textarea id="edit-description" name="mission_description" rows="4">${this.escapeHtml(mission.mission_description || '')}</textarea>
                        </div>
                        <div class="form-group">
                            <label for="edit-why">Why This Mission?</label>
                            <textarea id="edit-why" name="why_description" rows="3">${this.escapeHtml(mission.why_description || '')}</textarea>
                        </div>
                        <div class="form-group">
                            <label for="edit-challenges">Special Challenges</label>
                            <textarea id="edit-challenges" name="special_challenges" rows="3">${this.escapeHtml(mission.special_challenges || '')}</textarea>
                        </div>
                        <div class="form-group">
                            <label for="edit-notes">Notes & Tips</label>
                            <textarea id="edit-notes" name="notes" rows="3">${this.escapeHtml(mission.notes || '')}</textarea>
                        </div>
                        <div class="form-group">
                            <label for="edit-submitter-name">Your Name</label>
                            <input type="text" id="edit-submitter-name" name="submitter_name" placeholder="Your name" required>
                        </div>
                        <div class="form-group">
                            <label for="edit-submitter-email">Your Email (optional)</label>
                            <input type="email" id="edit-submitter-email" name="submitter_email" placeholder="your@email.com">
                        </div>
                        <button type="submit" class="btn-mission primary">Submit Suggestion</button>
                    </form>
                </div>
            </div>
        `;
        document.body.appendChild(modal);

        const form = modal.querySelector('#editSuggestionForm');
        form.addEventListener('submit', (e) => this.handleEditSuggestionSubmit(e, id));

        modal.addEventListener('click', (e) => {
            if (e.target === modal) {
                modal.remove();
            }
        });
    }

    async handleEditSuggestionSubmit(e, missionId) {
        e.preventDefault();

        const form = e.target;
        const formData = new FormData(form);
        const difficultyValue = parseInt(formData.get('difficulty'), 10);
        const suggestionData = {
            title: this.normalizeField(formData.get('title')),
            category: this.normalizeField(formData.get('category')),
            difficulty: Number.isNaN(difficultyValue) ? null : difficultyValue,
            route: this.normalizeField(formData.get('route')),
            suggested_route: this.normalizeWaypoints(formData.get('suggested_route')),
            pilot_experience: this.normalizeField(formData.get('pilot_experience')),
            objective: this.normalizeField(formData.get('objective')),
            mission_description: this.normalizeField(formData.get('mission_description')),
            why_description: this.normalizeField(formData.get('why_description')),
            special_challenges: this.normalizeField(formData.get('special_challenges')),
            notes: this.normalizeField(formData.get('notes')),
            submitter_name: this.normalizeField(formData.get('submitter_name')),
            submitter_email: this.normalizeField(formData.get('submitter_email'))
        };

        const validationError = this.validateMissionSubmission(suggestionData);
        if (validationError) {
            alert(validationError);
            return;
        }

        try {
            const response = await fetch(`${this.apiBaseUrl}/missions/${missionId}`, {
                method: 'PUT',
                headers: {
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify(suggestionData)
            });

            if (!response.ok) {
                let errorMessage = `Failed to submit suggestion (${response.status})`;
                try {
                    const errorData = await response.json();
                    if (errorData.error) {
                        errorMessage = errorData.error;
                    }
                } catch (e) {
                    errorMessage = `Failed to submit suggestion: ${response.statusText}`;
                }
                throw new Error(errorMessage);
            }

            const result = await response.json();
            console.log('✅ Edit suggestion submitted:', result);

            if (result.update_id) {
                const mission = this.missions.find(item => item.id === missionId);
                this.trackEditSuggestion({
                    id: result.update_id,
                    mission_id: missionId,
                    title: suggestionData.title || mission?.title,
                    status: result.status || 'pending'
                });
            }

            // Close modal
            document.querySelector('.modal-overlay')?.remove();
            alert('Thank you! Your edit suggestion has been submitted for admin review.');
        } catch (error) {
            console.error('❌ Failed to submit edit suggestion:', error);
            alert('Failed to submit suggestion:\n\n' + error.message);
        }
    }

    async deleteMission(id) {
        if (!confirm('Are you sure you want to delete this mission?')) {
            return;
        }

        console.log('🗑️ Delete mission:', id);

        try {
            const response = await fetch(`${this.apiBaseUrl}/missions/${id}`, {
                method: 'DELETE'
            });

            if (!response.ok) {
                throw new Error(`HTTP ${response.status}: ${response.statusText}`);
            }

            console.log('✅ Mission deleted successfully');
            await this.loadMissions(); // Reload the list
        } catch (error) {
            console.error('❌ Failed to delete mission:', error);
            alert('Failed to delete mission: ' + error.message);
        }
    }

    showNewMissionForm() {
        console.log('➕ Show new mission form');

        const modalHTML = `
            <div class="modal-overlay" id="missionFormModal">
                <div class="modal-content mission-form-modal">
                    <div class="modal-header">
                        <h2>✈️ Create New Mission</h2>
                        <button class="modal-close" onclick="app.closeModal()">&times;</button>
                    </div>
                    <form id="newMissionForm" class="mission-form">
                        <div class="form-section">
                            <h3>Basic Information</h3>

                            <div class="form-group">
                                <label for="title">Mission Title *</label>
                                <input type="text" id="title" name="title" required maxlength="255"
                                    placeholder="e.g., Class B Ops: LAX Bravo Transition">
                            </div>

                            <div class="form-row">
                                <div class="form-group">
                                    <label for="category">Category *</label>
                                    <select id="category" name="category" required>
                                        <option value="">Select a category</option>
                                        <option value="Training">Training</option>
                                        <option value="Proficiency">Proficiency</option>
                                        <option value="Cross-Country">Cross-Country</option>
                                        <option value="Emergency">Emergency</option>
                                    </select>
                                </div>

                                <div class="form-group">
                                    <label for="difficulty">Difficulty (1-10) *</label>
                                    <input type="number" id="difficulty" name="difficulty" required
                                        min="1" max="10" placeholder="1-10">
                                </div>

                <div class="form-group">
                                    <label for="pilot_experience">Pilot Experience</label>
                                    <select id="pilot_experience" name="pilot_experience">
                                        <option value="">Not specified</option>
                                        <option value="Beginner (< 100 hours)">Beginner (< 100 hours)</option>
                                        <option value="Intermediate (100-500 hours)">Intermediate (100-500 hours)</option>
                                        <option value="Advanced (500+ hours)">Advanced (500+ hours)</option>
                                        <option value="Commercial/ATP">Commercial/ATP</option>
                                    </select>
                </div>
                            </div>
                        </div>

                        <div class="form-section">
                            <h3>Mission Details</h3>

                <div class="form-group">
                                <label for="objective">Learning Objective *</label>
                                <textarea id="objective" name="objective" required rows="2"
                                    placeholder="Primary learning objective for this mission"></textarea>
                </div>

                            <div class="form-group">
                                <label for="mission_description">Mission Description *</label>
                                <textarea id="mission_description" name="mission_description" required rows="4"
                                    placeholder="Detailed description of what the pilot will do"></textarea>
                </div>

                            <div class="form-group">
                                <label for="why_description">Why This Mission? *</label>
                                <textarea id="why_description" name="why_description" required rows="3"
                                    placeholder="Educational rationale - why this mission is valuable"></textarea>
                            </div>
                        </div>

                        <div class="form-section">
                            <h3>Route Information</h3>

                <div class="form-group">
                                <label for="route">Route Description *</label>
                                <input type="text" id="route" name="route" required maxlength="500"
                                    placeholder="e.g., KPAO -> KSFO (coastal route)">
                </div>

                <div class="form-group">
                                <label for="suggested_route">Suggested Waypoints</label>
                                <input type="text" id="suggested_route" name="suggested_route" maxlength="500"
                                    placeholder="e.g., KPAO KWVI KHHR KTOA">
                                <small>Use ICAO airport codes separated by spaces</small>
                </div>
                        </div>

                        <div class="form-section">
                            <h3>Additional Information</h3>

                <div class="form-group">
                                <label for="special_challenges">Special Challenges</label>
                                <input type="text" id="special_challenges" name="special_challenges"
                                    placeholder="e.g., Mountain Flying, High Altitude, Night Operations">
                </div>

                            <div class="form-group">
                                <label for="notes">Notes & Tips</label>
                                <textarea id="notes" name="notes" rows="3"
                                    placeholder="Additional notes, tips, and considerations for pilots"></textarea>
                            </div>
                        </div>

                        <div class="form-section">
                            <h3>Submission Details</h3>

                            <div class="form-group">
                                <label for="submitter_name">Your Name *</label>
                                <input type="text" id="submitter_name" name="submitter_name" required maxlength="100"
                                    placeholder="Your name">
                            </div>

                            <div class="form-group">
                                <label for="submitter_email">Your Email (optional)</label>
                                <input type="email" id="submitter_email" name="submitter_email" maxlength="255"
                                    placeholder="you@example.com">
                            </div>
                        </div>

                <div class="form-actions">
                            <button type="button" class="btn btn-secondary" onclick="app.closeModal()">Cancel</button>
                            <button type="submit" class="btn btn-primary">Create Mission</button>
                </div>
            </form>
                </div>
            </div>
        `;

        document.body.insertAdjacentHTML('beforeend', modalHTML);

        const form = document.getElementById('newMissionForm');
        form.addEventListener('submit', (e) => this.handleMissionSubmit(e));
    }

    closeModal() {
        const modal = document.getElementById('missionFormModal');
        if (modal) {
            modal.remove();
        }
    }

    async handleMissionSubmit(e) {
        e.preventDefault();

        const form = e.target;
        const formData = new FormData(form);
        const difficultyValue = parseInt(formData.get('difficulty'), 10);

        // Build mission object
        const mission = {
            title: this.normalizeField(formData.get('title')),
            category: this.normalizeField(formData.get('category')),
            difficulty: Number.isNaN(difficultyValue) ? null : difficultyValue,
            objective: this.normalizeField(formData.get('objective')),
            mission_description: this.normalizeField(formData.get('mission_description')),
            why_description: this.normalizeField(formData.get('why_description')),
            route: this.normalizeField(formData.get('route')),
            suggested_route: this.normalizeWaypoints(formData.get('suggested_route')),
            pilot_experience: this.normalizeField(formData.get('pilot_experience')),
            special_challenges: this.normalizeField(formData.get('special_challenges')),
            notes: this.normalizeField(formData.get('notes')),
            submitter_name: this.normalizeField(formData.get('submitter_name')),
            submitter_email: this.normalizeField(formData.get('submitter_email'))
        };

        const validationError = this.validateMissionSubmission(mission);
        if (validationError) {
            alert(validationError);
            return;
        }

        try {
            const response = await fetch(`${this.apiBaseUrl}/submissions`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify(mission)
            });

            if (!response.ok) {
                // Try to get detailed error message from response body
                let errorMessage = `Failed to create mission (${response.status})`;
                try {
                    const errorData = await response.json();
                    if (errorData.error) {
                        errorMessage = errorData.error;
                        if (errorData.details) {
                            errorMessage += `\n\nDetails: ${errorData.details}`;
                        }
                    }
                } catch (e) {
                    // If JSON parsing fails, use status text
                    errorMessage = `Failed to create mission: ${response.statusText}`;
                }
                throw new Error(errorMessage);
            }

            const result = await response.json();
            console.log('✅ Mission created:', result);

            // Close modal and reload missions
            this.closeModal();
            await this.loadMissions();
            this.render();

            // Show appropriate success message
            if (result.message) {
                alert(result.message);
            } else {
                alert('Mission submitted for admin review.');
            }
        } catch (error) {
            console.error('❌ Failed to create mission:', error);
            alert('Failed to create mission:\n\n' + error.message);
        }
    }

    showAdminLogin() {
        console.log('🔐 Show admin login');

        const modalHTML = `
            <div class="modal-overlay" id="adminLoginModal">
                <div class="modal-content admin-login-modal">
                    <div class="modal-header">
                        <h2>🔐 Admin Login</h2>
                        <button class="modal-close" onclick="app.closeAdminModal()">&times;</button>
                    </div>
                    <form id="adminLoginForm" class="admin-login-form">
                        <div class="form-group">
                            <label for="admin_name">Username</label>
                            <input type="text" id="admin_name" name="admin_name" required 
                                placeholder="Enter admin username" autocomplete="username">
                        </div>

                        <div class="form-group">
                            <label for="password">Password</label>
                            <input type="password" id="password" name="password" required 
                                placeholder="Enter password" autocomplete="current-password">
                        </div>

                        <div class="form-actions">
                            <button type="button" class="btn btn-secondary" onclick="app.closeAdminModal()">Cancel</button>
                            <button type="submit" class="btn btn-primary">Login</button>
                        </div>

                        <div id="loginError" class="login-error" style="display: none;"></div>
                    </form>
                </div>
            </div>
        `;

        document.body.insertAdjacentHTML('beforeend', modalHTML);

        const form = document.getElementById('adminLoginForm');
        form.addEventListener('submit', (e) => this.handleAdminLogin(e));
    }

    closeAdminModal() {
        const modal = document.getElementById('adminLoginModal');
        if (modal) {
            modal.remove();
        }
    }

    async handleAdminLogin(e) {
        e.preventDefault();

        const form = e.target;
        const formData = new FormData(form);
        const credentials = {
            admin_name: formData.get('admin_name'),
            password: formData.get('password')
        };

        const submitBtn = form.querySelector('button[type="submit"]');
        const errorDiv = document.getElementById('loginError');
        
        // Disable submit button during request
        submitBtn.disabled = true;
        submitBtn.textContent = 'Logging in...';
        errorDiv.style.display = 'none';

        try {
            const response = await fetch(`${this.apiBaseUrl}/admin/login`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify(credentials)
            });

            if (!response.ok) {
                const error = await response.json();
                throw new Error(error.error || 'Login failed');
            }

            const result = await response.json();
            console.log('✅ Admin logged in:', result.admin_name);

            // Store the token
            localStorage.setItem('admin_token', result.token);
            localStorage.setItem('admin_name', result.admin_name);

            // Close modal
            this.closeAdminModal();

            // Update UI to show admin status
            this.updateAdminUI(true, result.admin_name);

            alert(`Welcome, ${result.admin_name}! You are now logged in as admin.`);
        } catch (error) {
            console.error('❌ Admin login failed:', error);
            errorDiv.textContent = error.message;
            errorDiv.style.display = 'block';
        } finally {
            submitBtn.disabled = false;
            submitBtn.textContent = 'Login';
        }
    }

    updateAdminUI(isAdmin, adminName = null) {
        const headerActions = document.querySelector('.header-actions');
        if (!headerActions) return;

        this.isAdmin = isAdmin;
        const displayName = adminName || localStorage.getItem('admin_name') || 'Admin';

        if (isAdmin) {
            headerActions.innerHTML = `
                <span class="admin-status">👤 Admin: ${this.escapeHtml(displayName)}</span>
                <button class="btn btn-primary" onclick="app.showNewMissionForm()">Create Mission</button>
                <button class="btn btn-secondary" onclick="app.handleAdminLogout()">Logout</button>
            `;
        } else {
            headerActions.innerHTML = `
                <button class="btn btn-primary" onclick="app.showNewMissionForm()">Create Mission</button>
                <button class="btn btn-secondary" onclick="app.showAdminLogin()">Admin Login</button>
            `;
        }

        if (isAdmin) {
            this.loadSubmissions();
            this.loadMissionUpdates();
        } else {
            this.submissions = [];
            this.submissionsError = null;
            this.missionUpdates = [];
            this.missionUpdatesError = null;
            this.renderAdminDashboard();
        }
    }

    handleAdminLogout() {
        if (confirm('Are you sure you want to logout?')) {
            localStorage.removeItem('admin_token');
            localStorage.removeItem('admin_name');
            this.isAdmin = false;
            this.updateAdminUI(false);
            console.log('👋 Admin logged out');
            alert('You have been logged out.');
        }
    }

    async checkAdminStatus() {
        const token = this.getAdminToken();
        const adminName = localStorage.getItem('admin_name');

        if (!token) {
            this.updateAdminUI(false);
            return;
        }

        try {
            const response = await fetch(`${this.apiBaseUrl}/admin/status`, {
                headers: {
                    'Authorization': `Bearer ${token}`
                }
            });
            
            if (response.ok) {
                const result = await response.json();
                if (result.is_admin) {
                    this.updateAdminUI(true, adminName || result.admin_name);
                    console.log('✅ Admin session validated');
                    return;
                }
            }

            // Token invalid, clear it
            localStorage.removeItem('admin_token');
            localStorage.removeItem('admin_name');
            this.updateAdminUI(false);
        } catch (error) {
            console.error('Failed to check admin status:', error);
            this.updateAdminUI(false);
        }
    }
}

// Initialize the app when DOM is ready
document.addEventListener('DOMContentLoaded', () => {
    console.log('🌐 DOM loaded, initializing Aviation Mission App...');
    window.app = new AviationMissionApp();
});
