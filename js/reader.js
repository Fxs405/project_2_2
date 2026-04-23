const ReaderManager = {
    readers: {},
    activeReaderId: 1,
    readingStartTime: null,
    currentReadingTime: 0,
    readingTimer: null,
    
    init() {
        this.createReader(1);
        this.createReader(2);
        this.hideReader(2);
    },
    
    createReader(readerId) {
        this.readers[readerId] = {
            id: readerId,
            currentBook: null,
            currentChapterIndex: 0,
            currentPageIndex: 0,
            pages: [],
            isPlaying: false,
            playInterval: null,
            scrollInterval: null,
            settings: {
                fontSize: 16,
                lineHeight: 1.8,
                pageMode: 'scroll',
                autoScrollSpeed: 30,
                autoPlaySpeed: 1500,
                theme: 'light'
            }
        };
        
        const savedSettings = Storage.getSettings();
        if (savedSettings) {
            this.readers[readerId].settings = { ...this.readers[readerId].settings, ...savedSettings };
        }
    },
    
    getActiveReader() {
        return this.readers[this.activeReaderId];
    },
    
    switchReader(readerId) {
        if (!this.readers[readerId]) return;
        this.activeReaderId = readerId;
        
        document.querySelectorAll('.reader-tab').forEach(tab => {
            tab.classList.toggle('active', parseInt(tab.dataset.tab) === readerId);
        });
        
        document.querySelectorAll('.reader-panel').forEach(panel => {
            panel.classList.toggle('active', parseInt(panel.id.split('-')[1]) === readerId);
            panel.style.display = parseInt(panel.id.split('-')[1]) === readerId ? 'flex' : 'none';
        });
        
        this.updateSettingsUI();
    },
    
    showReader(readerId) {
        const reader = this.readers[readerId];
        if (!reader) return;
        
        const readerPanel = document.getElementById(`reader-${readerId}`);
        const readerTab = document.querySelector(`.reader-tab[data-tab="${readerId}"]`);
        
        if (readerPanel) {
            readerPanel.style.display = 'flex';
        }
        if (readerTab) {
            readerTab.style.display = 'flex';
        }
        
        this.updateReaderLayout();
    },
    
    hideReader(readerId) {
        const reader = this.readers[readerId];
        if (!reader) return;
        
        this.stopAutoPlay(readerId);
        
        const readerPanel = document.getElementById(`reader-${readerId}`);
        const readerTab = document.querySelector(`.reader-tab[data-tab="${readerId}"]`);
        
        if (readerPanel) {
            readerPanel.style.display = 'none';
        }
        if (readerTab) {
            readerTab.style.display = 'none';
        }
        
        if (this.activeReaderId === readerId) {
            this.switchReader(readerId === 1 ? 2 : 1);
        }
        
        this.updateReaderLayout();
    },
    
    updateReaderLayout() {
        const container = document.getElementById('reader-container');
        const readers = Object.values(this.readers);
        const visibleReaders = readers.filter(r => {
            const panel = document.getElementById(`reader-${r.id}`);
            return panel && panel.style.display !== 'none';
        });
        
        if (visibleReaders.length === 2) {
            container.classList.add('dual-reader');
            visibleReaders.forEach(r => {
                const panel = document.getElementById(`reader-${r.id}`);
                if (panel) panel.classList.add('dual-mode');
            });
        } else {
            container.classList.remove('dual-reader');
            readers.forEach(r => {
                const panel = document.getElementById(`reader-${r.id}`);
                if (panel) panel.classList.remove('dual-mode');
            });
        }
    },
    
    startReadingTimer() {
        this.readingStartTime = Date.now();
        this.currentReadingTime = 0;
        
        if (this.readingTimer) {
            clearInterval(this.readingTimer);
        }
        
        this.readingTimer = setInterval(() => {
            this.currentReadingTime += 1;
            this.updateReadingTimeDisplay();
            
            const activeReader = this.getActiveReader();
            if (activeReader && activeReader.currentBook) {
                Storage.updateReadingTime(activeReader.currentBook.id, 1);
            }
        }, 1000);
    },
    
    stopReadingTimer() {
        if (this.readingTimer) {
            clearInterval(this.readingTimer);
            this.readingTimer = null;
        }
        this.readingStartTime = null;
    },
    
    updateReadingTimeDisplay() {
        const currentTimeEl = document.getElementById('current-reading-time');
        const totalTimeEl = document.getElementById('total-reading-time');
        
        if (currentTimeEl) {
            currentTimeEl.textContent = this.formatTime(this.currentReadingTime);
        }
        
        const activeReader = this.getActiveReader();
        if (activeReader && activeReader.currentBook && totalTimeEl) {
            const totalTime = Storage.getReadingTime(activeReader.currentBook.id) + this.currentReadingTime;
            totalTimeEl.textContent = this.formatTime(totalTime);
        }
    },
    
    formatTime(seconds) {
        const h = Math.floor(seconds / 3600);
        const m = Math.floor((seconds % 3600) / 60);
        const s = seconds % 60;
        return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
    },
    
    async loadBook(readerId, book) {
        const reader = this.readers[readerId];
        if (!reader) return false;
        
        reader.currentBook = book;
        reader.currentChapterIndex = book.currentChapter || 0;
        reader.currentPageIndex = book.currentPage || 0;
        
        if (book.chapters && book.chapters.length > 0) {
            await this.loadChapter(readerId, reader.currentChapterIndex);
        }
        
        const titleEl = document.getElementById(`reader-title-${readerId}`);
        if (titleEl) {
            titleEl.textContent = book.title || '';
        }
        
        const tabTitle = document.querySelector(`.reader-tab[data-tab="${readerId}"] .tab-title`);
        if (tabTitle) {
            tabTitle.textContent = book.title || `阅读器 ${readerId}`;
        }
        
        Storage.addHistory(book);
        
        this.startReadingTimer();
        this.updateReadingTimeDisplay();
        
        return true;
    },
    
    async loadChapter(readerId, chapterIndex) {
        const reader = this.readers[readerId];
        if (!reader || !reader.currentBook || !reader.currentBook.chapters) {
            return false;
        }
        
        if (chapterIndex < 0 || chapterIndex >= reader.currentBook.chapters.length) {
            return false;
        }
        
        reader.currentChapterIndex = chapterIndex;
        reader.currentPageIndex = 0;
        
        const chapter = reader.currentBook.chapters[chapterIndex];
        reader.pages = Parser.parseContentToPages(chapter.content, reader.settings);
        
        this.updateReaderHeader(readerId, chapter.title);
        
        if (reader.settings.pageMode === 'page') {
            this.renderPages(readerId);
        } else {
            this.renderScroll(readerId);
        }
        
        this.updateProgress(readerId);
        this.saveProgress(readerId);
        
        return true;
    },
    
    updateReaderHeader(readerId, chapterTitle) {
        const chapterElement = document.getElementById(`reader-chapter-${readerId}`);
        if (chapterElement) {
            chapterElement.textContent = chapterTitle || '';
        }
    },
    
    renderScroll(readerId) {
        const reader = this.readers[readerId];
        if (!reader) return;
        
        const content = document.getElementById(`reader-content-${readerId}`);
        const chapter = reader.currentBook.chapters[reader.currentChapterIndex];
        
        let html = `<h2>${chapter.title}</h2>`;
        const paragraphs = Parser.splitContentToParagraphs(chapter.content);
        
        paragraphs.forEach(para => {
            html += `<p>${para}</p>`;
        });
        
        if (content) {
            content.innerHTML = html;
            content.scrollTop = 0;
            
            content.onscroll = () => this.onScroll(readerId);
        }
    },
    
    renderPages(readerId) {
        const reader = this.readers[readerId];
        if (!reader) return;
        
        const content = document.getElementById(`reader-content-${readerId}`);
        
        if (!content) return;
        
        if (reader.pages.length === 0) {
            content.innerHTML = '<p>暂无内容</p>';
            return;
        }
        
        let html = '';
        reader.pages.forEach((page, index) => {
            const active = index === reader.currentPageIndex ? 'active' : '';
            html += `<div class="page ${active}" data-page="${index}">${page}</div>`;
        });
        
        content.innerHTML = html;
    },
    
    onScroll(readerId) {
        const content = document.getElementById(`reader-content-${readerId}`);
        if (!content) return;
        
        const scrollTop = content.scrollTop;
        const scrollHeight = content.scrollHeight - content.clientHeight;
        
        if (scrollHeight > 0) {
            const progress = (scrollTop / scrollHeight) * 100;
            this.updateProgressUI(progress);
        }
    },
    
    nextPage(readerId) {
        const reader = this.readers[readerId];
        if (!reader) return false;
        
        if (reader.settings.pageMode === 'page') {
            if (reader.currentPageIndex < reader.pages.length - 1) {
                reader.currentPageIndex++;
                this.showCurrentPage(readerId);
                this.updateProgress(readerId);
                this.saveProgress(readerId);
                return true;
            } else {
                return this.nextChapter(readerId);
            }
        } else {
            const content = document.getElementById(`reader-content-${readerId}`);
            if (content) {
                const viewHeight = content.clientHeight;
                content.scrollTop += viewHeight * 0.8;
            }
            return true;
        }
    },
    
    prevPage(readerId) {
        const reader = this.readers[readerId];
        if (!reader) return false;
        
        if (reader.settings.pageMode === 'page') {
            if (reader.currentPageIndex > 0) {
                reader.currentPageIndex--;
                this.showCurrentPage(readerId);
                this.updateProgress(readerId);
                this.saveProgress(readerId);
                return true;
            } else {
                return this.prevChapter(readerId);
            }
        } else {
            const content = document.getElementById(`reader-content-${readerId}`);
            if (content) {
                const viewHeight = content.clientHeight;
                content.scrollTop -= viewHeight * 0.8;
            }
            return true;
        }
    },
    
    showCurrentPage(readerId) {
        const reader = this.readers[readerId];
        if (!reader) return;
        
        const content = document.getElementById(`reader-content-${readerId}`);
        if (!content) return;
        
        const pages = content.querySelectorAll('.page');
        pages.forEach((page, index) => {
            if (index === reader.currentPageIndex) {
                page.classList.add('active');
            } else {
                page.classList.remove('active');
            }
        });
    },
    
    nextChapter(readerId) {
        const reader = this.readers[readerId];
        if (!reader) return false;
        
        if (reader.currentChapterIndex < reader.currentBook.totalChapters - 1) {
            return this.loadChapter(readerId, reader.currentChapterIndex + 1);
        }
        return false;
    },
    
    prevChapter(readerId) {
        const reader = this.readers[readerId];
        if (!reader) return false;
        
        if (reader.currentChapterIndex > 0) {
            return this.loadChapter(readerId, reader.currentChapterIndex - 1);
        }
        return false;
    },
    
    goToChapter(readerId, chapterIndex) {
        return this.loadChapter(readerId, chapterIndex);
    },
    
    goToProgress(readerId, progress) {
        const reader = this.readers[readerId];
        if (!reader) return;
        
        if (reader.settings.pageMode === 'page') {
            const totalPages = reader.pages.length;
            const targetPage = Math.floor((progress / 100) * (totalPages - 1));
            reader.currentPageIndex = targetPage;
            this.showCurrentPage(readerId);
        } else {
            const content = document.getElementById(`reader-content-${readerId}`);
            if (content) {
                const scrollHeight = content.scrollHeight - content.clientHeight;
                content.scrollTop = (progress / 100) * scrollHeight;
            }
        }
        
        this.saveProgress(readerId);
    },
    
    updateProgress(readerId) {
        const reader = this.readers[readerId];
        if (!reader) return;
        
        let progress = 0;
        
        if (reader.settings.pageMode === 'page') {
            const totalPages = reader.pages.length;
            if (totalPages > 0) {
                progress = ((reader.currentPageIndex + 1) / totalPages) * 100;
            }
        } else {
            const content = document.getElementById(`reader-content-${readerId}`);
            if (content) {
                const scrollHeight = content.scrollHeight - content.clientHeight;
                if (scrollHeight > 0) {
                    progress = (content.scrollTop / scrollHeight) * 100;
                }
            }
        }
        
        this.updateProgressUI(progress);
    },
    
    updateProgressUI(progress) {
        const slider = document.getElementById('progress-slider');
        const text = document.getElementById('progress-text');
        
        if (slider) slider.value = progress.toFixed(2);
        if (text) text.textContent = `${progress.toFixed(1)}%`;
    },
    
    saveProgress(readerId) {
        const reader = this.readers[readerId];
        if (!reader || !reader.currentBook) return;
        
        let progress = 0;
        
        if (reader.settings.pageMode === 'page') {
            const totalPages = reader.pages.length;
            if (totalPages > 0) {
                progress = (reader.currentPageIndex / totalPages) * 100;
            }
        }
        
        Storage.updateBookProgress(
            reader.currentBook.id,
            progress,
            reader.currentChapterIndex,
            reader.currentPageIndex
        );
    },
    
    startAutoPlay(readerId) {
        const reader = this.readers[readerId];
        if (!reader || reader.isPlaying) return;
        
        reader.isPlaying = true;
        const btn = document.getElementById('btn-play');
        if (btn) btn.textContent = '⏸️';
        
        if (reader.settings.pageMode === 'page') {
            reader.playInterval = setInterval(() => {
                const hasNext = this.nextPage(readerId);
                if (!hasNext) {
                    this.stopAutoPlay(readerId);
                }
            }, reader.settings.autoPlaySpeed);
        } else {
            this.startAutoScroll(readerId);
        }
    },
    
    startAutoScroll(readerId) {
        const reader = this.readers[readerId];
        if (!reader) return;
        
        const content = document.getElementById(`reader-content-${readerId}`);
        if (!content) return;
        
        reader.scrollInterval = setInterval(() => {
            const maxScroll = content.scrollHeight - content.clientHeight;
            if (content.scrollTop >= maxScroll) {
                const hasNext = this.nextChapter(readerId);
                if (!hasNext) {
                    this.stopAutoPlay(readerId);
                }
            } else {
                content.scrollTop += reader.settings.autoScrollSpeed / 60;
                this.onScroll(readerId);
            }
        }, 1000 / 60);
    },
    
    stopAutoPlay(readerId) {
        const reader = this.readers[readerId];
        if (!reader || !reader.isPlaying) return;
        
        reader.isPlaying = false;
        const btn = document.getElementById('btn-play');
        if (btn) btn.textContent = '▶️';
        
        if (reader.playInterval) {
            clearInterval(reader.playInterval);
            reader.playInterval = null;
        }
        
        if (reader.scrollInterval) {
            clearInterval(reader.scrollInterval);
            reader.scrollInterval = null;
        }
    },
    
    toggleAutoPlay(readerId) {
        const reader = this.readers[readerId];
        if (!reader) return;
        
        if (reader.isPlaying) {
            this.stopAutoPlay(readerId);
        } else {
            this.startAutoPlay(readerId);
        }
    },
    
    updateSettings(readerId, newSettings) {
        const reader = this.readers[readerId];
        if (!reader) return;
        
        reader.settings = { ...reader.settings, ...newSettings };
        Storage.saveSettings(reader.settings);
        this.applySettings(readerId);
        
        if (reader.currentBook) {
            this.loadChapter(readerId, reader.currentChapterIndex);
        }
    },
    
    applySettings(readerId) {
        const reader = this.readers[readerId];
        if (!reader) return;
        
        document.documentElement.setAttribute('data-theme', reader.settings.theme);
        
        const readerContent = document.getElementById(`reader-content-${readerId}`);
        if (readerContent) {
            readerContent.style.fontSize = `${reader.settings.fontSize}px`;
            readerContent.style.lineHeight = reader.settings.lineHeight;
        }
        
        this.updateSettingsUI();
    },
    
    updateSettingsUI() {
        const activeReader = this.getActiveReader();
        if (!activeReader) return;
        
        const settings = activeReader.settings;
        
        const fontSizeSlider = document.getElementById('font-size-slider');
        const fontSizeDisplay = document.getElementById('font-size-display');
        const lineHeightSlider = document.getElementById('line-height-slider');
        const scrollSpeedSlider = document.getElementById('auto-scroll-speed');
        const scrollSpeedDisplay = document.getElementById('scroll-speed-display');
        const themeBtns = document.querySelectorAll('.theme-btn');
        const pageModeRadios = document.querySelectorAll('input[name="page-mode"]');
        
        if (fontSizeSlider) fontSizeSlider.value = settings.fontSize;
        if (fontSizeDisplay) fontSizeDisplay.textContent = `${settings.fontSize}px`;
        if (lineHeightSlider) lineHeightSlider.value = settings.lineHeight;
        if (scrollSpeedSlider) scrollSpeedSlider.value = settings.autoScrollSpeed;
        if (scrollSpeedDisplay) scrollSpeedDisplay.textContent = `${settings.autoScrollSpeed} 像素/秒`;
        
        themeBtns.forEach(btn => {
            btn.classList.toggle('active', btn.dataset.theme === settings.theme);
        });
        
        pageModeRadios.forEach(radio => {
            radio.checked = radio.value === settings.pageMode;
        });
    },
    
    getChapterList(readerId) {
        const reader = this.readers[readerId];
        if (!reader || !reader.currentBook || !reader.currentBook.chapters) {
            return [];
        }
        
        return reader.currentBook.chapters.map(chapter => ({
            index: chapter.index,
            title: chapter.title,
            isCurrent: chapter.index === reader.currentChapterIndex
        }));
    },
    
    closeBook(readerId) {
        const reader = this.readers[readerId];
        if (!reader) return;
        
        this.stopAutoPlay(readerId);
        this.saveProgress(readerId);
        this.stopReadingTimer();
        
        reader.currentBook = null;
        reader.currentChapterIndex = 0;
        reader.currentPageIndex = 0;
        reader.pages = [];
        
        const tabTitle = document.querySelector(`.reader-tab[data-tab="${readerId}"] .tab-title`);
        if (tabTitle) {
            tabTitle.textContent = `阅读器 ${readerId}`;
        }
    }
};

const Reader = {
    currentBook: null,
    currentChapterIndex: 0,
    currentPageIndex: 0,
    pages: [],
    isPlaying: false,
    playInterval: null,
    settings: {},
    
    init() {
        ReaderManager.init();
        this.settings = ReaderManager.getActiveReader().settings;
    },
    
    async loadBook(book) {
        return ReaderManager.loadBook(ReaderManager.activeReaderId, book);
    },
    
    async loadChapter(chapterIndex) {
        return ReaderManager.loadChapter(ReaderManager.activeReaderId, chapterIndex);
    },
    
    updateReaderHeader(chapterTitle) {
        return ReaderManager.updateReaderHeader(ReaderManager.activeReaderId, chapterTitle);
    },
    
    renderScroll() {
        return ReaderManager.renderScroll(ReaderManager.activeReaderId);
    },
    
    renderPages() {
        return ReaderManager.renderPages(ReaderManager.activeReaderId);
    },
    
    onScroll() {
        return ReaderManager.onScroll(ReaderManager.activeReaderId);
    },
    
    nextPage() {
        return ReaderManager.nextPage(ReaderManager.activeReaderId);
    },
    
    prevPage() {
        return ReaderManager.prevPage(ReaderManager.activeReaderId);
    },
    
    showCurrentPage() {
        return ReaderManager.showCurrentPage(ReaderManager.activeReaderId);
    },
    
    nextChapter() {
        return ReaderManager.nextChapter(ReaderManager.activeReaderId);
    },
    
    prevChapter() {
        return ReaderManager.prevChapter(ReaderManager.activeReaderId);
    },
    
    goToChapter(chapterIndex) {
        return ReaderManager.goToChapter(ReaderManager.activeReaderId, chapterIndex);
    },
    
    goToProgress(progress) {
        return ReaderManager.goToProgress(ReaderManager.activeReaderId, progress);
    },
    
    updateProgress() {
        return ReaderManager.updateProgress(ReaderManager.activeReaderId);
    },
    
    updateProgressUI(progress) {
        return ReaderManager.updateProgressUI(progress);
    },
    
    saveProgress() {
        return ReaderManager.saveProgress(ReaderManager.activeReaderId);
    },
    
    startAutoPlay() {
        return ReaderManager.startAutoPlay(ReaderManager.activeReaderId);
    },
    
    stopAutoPlay() {
        return ReaderManager.stopAutoPlay(ReaderManager.activeReaderId);
    },
    
    toggleAutoPlay() {
        return ReaderManager.toggleAutoPlay(ReaderManager.activeReaderId);
    },
    
    updateSettings(newSettings) {
        const targetRadios = document.querySelectorAll('input[name="settings-target"]');
        let target = 'current';
        targetRadios.forEach(radio => {
            if (radio.checked) target = radio.value;
        });
        
        if (target === 'both') {
            Object.keys(ReaderManager.readers).forEach(id => {
                ReaderManager.updateSettings(parseInt(id), newSettings);
            });
        } else {
            return ReaderManager.updateSettings(ReaderManager.activeReaderId, newSettings);
        }
    },
    
    applySettings() {
        return ReaderManager.applySettings(ReaderManager.activeReaderId);
    },
    
    updateSettingsUI() {
        return ReaderManager.updateSettingsUI();
    },
    
    getChapterList() {
        return ReaderManager.getChapterList(ReaderManager.activeReaderId);
    },
    
    closeBook() {
        return ReaderManager.closeBook(ReaderManager.activeReaderId);
    }
};
