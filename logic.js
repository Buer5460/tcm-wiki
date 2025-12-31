// 🔴 请替换为你的 Supabase 配置
const SUPABASE_URL = 'https://pjapxlgzcorialyucjxt.supabase.co';
const SUPABASE_KEY = 'sb_publishable_lXi7y3DBqcrMzyMXYpChnQ_F3Ne3UEF';

const { createClient } = supabase;
const sb = createClient(SUPABASE_URL, SUPABASE_KEY);
const { createApp, ref, computed, onMounted } = Vue;

createApp({
    setup() {
        // --- 状态变量 ---
        const currentView = ref('home');
        const user = ref(null);
        const profile = ref(null);
        const isSubmitting = ref(false); // 防抖状态
        const startTime = ref(Date.now()); // 计时器

        // 数据类
        const books = ref([]);
        const posts = ref([]);
        const categories = ['偏方', '中医师推荐', '药材', '食疗', '书籍推荐'];
        const currentCat = ref('偏方');
        
        // Wiki 相关
        const demoText = ref([
            "太阳之为病，脉浮，头项强痛而恶寒。",
            "太阳病，发热，汗出，恶风，脉缓者，名为中风。",
            "太阳病，或已发热，或未发热，必恶寒，体痛，呕逆，脉阴阳俱紧者，名为伤寒。",
            "伤寒一日，太阳受之，脉若静者，为不传；颇欲吐，若躁烦，脉数急者，为传也。"
        ]);
        const currentSentenceId = ref(null); // 当前选中的句子
        const showSidebar = ref(false);
        const annotations = ref([]); // 所有批注
        const newAnnoContent = ref('');

        // Admin 相关
        const adminTab = ref('users');
        const allUsers = ref([]);
        const analyticsData = ref([]);

        // 交互类
        const showAuthModal = ref(false);
        const showPostModal = ref(false);
        const isRegister = ref(false);
        const auth = ref({email:'', password:'', username:''});
        const newPost = ref({title:'', content:'', category:''});

        // --- 计算属性 ---
        const filteredPosts = computed(() => posts.value.filter(p => p.category === currentCat.value));
        const currentAnnotations = computed(() => {
            if (currentSentenceId.value === null) return [];
            return annotations.value.filter(a => a.sentence_id === currentSentenceId.value);
        });

        // --- 初始化 ---
        onMounted(async () => {
            logEvent('view_page', 'init'); // 埋点：进入页面
            
            const { data } = await sb.auth.getSession();
            if(data.session) {
                user.value = data.session.user;
                await fetchProfile(user.value.id);
            }
            
            fetchBooks();
            fetchPosts();
            fetchAnnotations(); // 获取所有批注
        });

        // --- 核心逻辑 ---

        // 1. 视图切换 & 埋点
        function changeView(view) {
            // 计算上一页停留时间
            const duration = Math.round((Date.now() - startTime.value) / 1000);
            logEvent('leave_view', currentView.value, duration);
            
            currentView.value = view;
            startTime.value = Date.now(); // 重置计时
            logEvent('view_page', view);

            if(view === 'admin' && profile.value?.role === 'admin') {
                fetchAdminData();
            }
        }

        // 2. 埋点函数
        async function logEvent(type, detail, duration = 0) {
            await sb.from('user_events').insert({
                user_id: user.value?.id,
                event_type: type,
                event_detail: detail,
                stay_duration: duration
            });
        }

        // 3. Wiki 研习逻辑
        function selectSentence(idx) {
            currentSentenceId.value = idx;
            showSidebar.value = true;
            logEvent('click_sentence', `id_${idx}`);
        }

        function sentenceHasNote(idx) {
            return annotations.value.some(a => a.sentence_id === idx);
        }

        async function submitAnnotation() {
            if(!newAnnoContent.value.trim()) return;
            if(isSubmitting.value) return; // 防重复
            isSubmitting.value = true;

            const { error } = await sb.from('annotations').insert({
                sentence_id: currentSentenceId.value,
                content: newAnnoContent.value,
                user_id: user.value.id,
                user_name: profile.value.username,
                book_id: 'shanghan_demo'
            });

            isSubmitting.value = false;
            if(!error) {
                alert('批注发表成功！');
                newAnnoContent.value = '';
                fetchAnnotations(); // 刷新
                updatePoints(2);
                logEvent('submit_annotation', `sent_${currentSentenceId.value}`);
            }
        }

        async function fetchAnnotations() {
            const { data } = await sb.from('annotations').select('*').order('created_at', { ascending: false });
            if(data) annotations.value = data;
        }

        // 4. 管理员逻辑 (模块化)
        async function fetchAdminData() {
            const { data: users } = await sb.from('profiles').select('*').order('created_at');
            allUsers.value = users;
            const { data: events } = await sb.from('user_events').select('*').order('created_at', {ascending:false}).limit(50);
            analyticsData.value = events;
        }

        async function toggleRole(targetUser) {
            if(!confirm(`确定要更改 ${targetUser.username} 的权限吗？`)) return;
            const newRole = targetUser.role === 'admin' ? 'user' : 'admin';
            const { error } = await sb.from('profiles').update({ role: newRole }).eq('id', targetUser.id);
            if(!error) {
                alert('权限已修改');
                fetchAdminData();
            }
        }

        // 5. 论坛防抖发布
        async function submitPost() {
            if(!newPost.value.title) return alert('请填写标题');
            if(isSubmitting.value) return; 
            isSubmitting.value = true; // 锁定

            await sb.from('posts').insert({
                title: newPost.value.title,
                content: newPost.value.content,
                category: newPost.value.category,
                author_id: user.value.id,
                author_name: profile.value.username
            });

            isSubmitting.value = false; // 解锁
            showPostModal.value = false;
            updatePoints(5);
            fetchPosts();
            logEvent('submit_post', newPost.value.category);
            newPost.value = {title:'', content:'', category:''};
        }

        // --- 通用/基础逻辑 ---
        async function fetchProfile(uid) {
            const { data } = await sb.from('profiles').select('*').eq('id', uid).single();
            if(data) profile.value = data;
        }

        async function updatePoints(num) {
            const newP = (profile.value.points || 0) + num;
            await sb.from('profiles').update({points: newP}).eq('id', user.value.id);
            profile.value.points = newP;
        }

        async function handleAuth() {
            isSubmitting.value = true;
            try {
                if(isRegister.value) {
                    const { error } = await sb.auth.signUp({
                        email: auth.value.email, password: auth.value.password,
                        options: { data: { username: auth.value.username } }
                    });
                    if(!error) { alert('注册成功，请登录'); isRegister.value=false; }
                    else alert(error.message);
                } else {
                    const { data, error } = await sb.auth.signInWithPassword({
                        email: auth.value.email, password: auth.value.password
                    });
                    if(!error) { 
                        user.value = data.user; 
                        await fetchProfile(user.value.id); 
                        showAuthModal.value=false; 
                    } else alert(error.message);
                }
            } finally {
                isSubmitting.value = false;
            }
        }
        
        async function handleUpload(e) { /* 同上，省略重复代码，但加上 logEvent('upload') */ }
        async function fetchBooks() { 
            const { data } = await sb.from('books').select('*'); books.value = data || []; 
        }
        async function fetchPosts() {
            const { data } = await sb.from('posts').select('*'); posts.value = data || [];
        }
        function signOut() { sb.auth.signOut(); user.value=null; location.reload(); }

        return {
            currentView, changeView, user, profile, isSubmitting,
            books, filteredPosts, allUsers, analyticsData,
            categories, currentCat, demoText, currentSentenceId, showSidebar, currentAnnotations, newAnnoContent,
            showAuthModal, showPostModal, isRegister, auth, newPost, adminTab,
            handleAuth, signOut, submitPost, submitAnnotation, selectSentence, sentenceHasNote, toggleRole,
            handleUpload: async(e)=>{ /* 简化占位 */ }, logEvent
        };
    }
}).mount('#app');