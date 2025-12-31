// 🔴 请替换为你的 Supabase 配置
const SUPABASE_URL = 'https://pjapxlgzcorialyucjxt.supabase.co';
const SUPABASE_KEY = 'sb_publishable_lXi7y3DBqcrMzyMXYpChnQ_F3Ne3UEF';

const { createClient } = supabase;
const sb = createClient(SUPABASE_URL, SUPABASE_KEY);
const { createApp, ref, computed, onMounted } = Vue;

createApp({
    setup() {
        // --- 状态 ---
        const currentView = ref('home');
        const user = ref(null);
        const profile = ref(null);
        const isSubmitting = ref(false);
        const uploadStatus = ref('');

        // 数据
        const books = ref([]);
        const posts = ref([]);
        const categories = ['偏方', '中医师推荐', '药材', '食疗', '书籍推荐'];
        const currentCat = ref('偏方');
        
        // Wiki & 批注
        const demoText = ref([
            "太阳之为病，脉浮，头项强痛而恶寒。",
            "太阳病，发热，汗出，恶风，脉缓者，名为中风。",
            "太阳病，或已发热，或未发热，必恶寒，体痛，呕逆，脉阴阳俱紧者，名为伤寒。"
        ]);
        const currentSentenceId = ref(null);
        const showSidebar = ref(false);
        const annotations = ref([]); // 原始平铺数据
        const newAnnoContent = ref('');
        
        // 二级回复状态
        const replyTargetId = ref(null); // 当前正在回复哪条ID
        const replyContent = ref('');

        // 交互
        const showAuthModal = ref(false);
        const showPostModal = ref(false);
        const isRegister = ref(false);
        const auth = ref({email:'', password:'', username:''});
        const newPost = ref({title:'', content:'', category:''});
        const adminTab = ref('users');
        const allUsers = ref([]);
        const analyticsData = ref([]);

        // --- 计算属性 ---
        const filteredPosts = computed(() => posts.value.filter(p => p.category === currentCat.value));
        
        // 处理批注的层级结构 (Parent -> Children)
        const currentAnnotations = computed(() => {
            if (currentSentenceId.value === null) return [];
            // 1. 过滤出当前句子的所有批注
            const raw = annotations.value.filter(a => a.sentence_id === currentSentenceId.value);
            // 2. 找到所有主批注 (parent_id 为空的)
            const parents = raw.filter(a => !a.parent_id);
            // 3. 把子批注挂载到主批注的 replies 属性下
            parents.forEach(p => {
                p.replies = raw.filter(child => child.parent_id === p.id);
            });
            return parents;
        });

        // --- 初始化 ---
        onMounted(async () => {
            const { data } = await sb.auth.getSession();
            if(data.session) {
                user.value = data.session.user;
                fetchProfile(user.value.id);
            }
            fetchBooks();
            fetchPosts();
            fetchAnnotations();
        });

        // --- 修复：上传功能 ---
        async function handleUpload(e) {
            const file = e.target.files[0];
            if(!file) return;
            uploadStatus.value = "上传中...";
            
            // 1. 上传
            const path = `${Date.now()}_${file.name}`;
            const { error: upErr } = await sb.storage.from('books').upload(path, file);
            if(upErr) { uploadStatus.value = "上传失败:" + upErr.message; return; }
            
            // 2. 获取链接
            const { data: urlData } = sb.storage.from('books').getPublicUrl(path);
            
            // 3. 写入数据库
            await sb.from('books').insert({
                title: file.name,
                file_url: urlData.publicUrl,
                uploader_id: user.value.id,
                uploader_name: profile.value?.username || '匿名'
            });
            
            uploadStatus.value = "上传成功";
            fetchBooks();
            logEvent('upload_book', file.name);
        }

        // --- 二级批注逻辑 ---
        function replyTo(anno) {
            replyTargetId.value = anno.id;
            replyContent.value = '';
        }

        async function submitReply(parentId) {
            if(!replyContent.value) return;
            
            const { error } = await sb.from('annotations').insert({
                sentence_id: currentSentenceId.value,
                content: replyContent.value,
                parent_id: parentId, // 关键：关联父ID
                user_id: user.value.id,
                user_name: profile.value.username,
                book_id: 'shanghan_demo'
            });
            
            if(!error) {
                replyTargetId.value = null; // 关闭输入框
                fetchAnnotations(); // 刷新
            }
        }

        // --- 常规逻辑 ---
        function changeView(view) {
            currentView.value = view;
            if(view==='admin') fetchAdminData();
        }

        function selectSentence(idx) {
            currentSentenceId.value = idx;
            showSidebar.value = true;
        }
        
        function sentenceHasNote(idx) {
            return annotations.value.some(a => a.sentence_id === idx);
        }

        async function submitAnnotation() {
            if(!newAnnoContent.value) return;
            isSubmitting.value = true;
            await sb.from('annotations').insert({
                sentence_id: currentSentenceId.value,
                content: newAnnoContent.value,
                user_id: user.value.id,
                user_name: profile.value.username,
                book_id: 'shanghan_demo'
            });
            isSubmitting.value = false;
            newAnnoContent.value = '';
            fetchAnnotations();
        }

        async function fetchAnnotations() {
            // 获取所有批注（包括回复）
            const { data } = await sb.from('annotations').select('*').order('created_at', {ascending: true});
            if(data) annotations.value = data;
        }

        async function submitPost() {
            if(!newPost.value.title) return;
            isSubmitting.value = true;
            await sb.from('posts').insert({
                ...newPost.value, author_id: user.value.id, author_name: profile.value.username
            });
            isSubmitting.value = false;
            showPostModal.value = false;
            fetchPosts();
        }

        async function handleAuth() {
            // ... (保持之前的登录逻辑，为了篇幅简略，此处复用之前逻辑)
             try {
                if(isRegister.value) {
                    const { error } = await sb.auth.signUp({
                        email: auth.value.email, password: auth.value.password,
                        options: { data: { username: auth.value.username } }
                    });
                    if(!error) { alert('注册成功'); isRegister.value=false; }
                    else alert(error.message);
                } else {
                    const { data, error } = await sb.auth.signInWithPassword(auth.value);
                    if(!error) { 
                        user.value = data.user; 
                        await fetchProfile(user.value.id); 
                        showAuthModal.value=false; 
                    } else alert(error.message);
                }
            } catch(e){}
        }

        // 基础函数
        async function fetchProfile(uid) {
            const { data } = await sb.from('profiles').select('*').eq('id', uid).single();
            if(data) profile.value = data;
        }
        async function fetchBooks() { 
            const { data } = await sb.from('books').select('*'); books.value = data||[]; 
        }
        async function fetchPosts() {
            const { data } = await sb.from('posts').select('*'); posts.value = data||[];
        }
        async function logEvent(type, detail) {
            if(user.value) await sb.from('user_events').insert({user_id:user.value.id, event_type:type, event_detail:detail});
        }
        async function fetchAdminData() {
            const { data:u } = await sb.from('profiles').select('*'); allUsers.value=u;
            const { data:e } = await sb.from('user_events').select('*').limit(50); analyticsData.value=e;
        }
        async function toggleRole(u) {
            const newRole = u.role==='admin'?'user':'admin';
            await sb.from('profiles').update({role:newRole}).eq('id',u.id);
            fetchAdminData();
        }
        function signOut() { sb.auth.signOut(); location.reload(); }

        return {
            currentView, changeView, user, profile, isSubmitting, uploadStatus,
            books, filteredPosts, allUsers, analyticsData,
            categories, currentCat, demoText, currentSentenceId, showSidebar, currentAnnotations, newAnnoContent,
            showAuthModal, showPostModal, isRegister, auth, newPost, adminTab,
            handleAuth, signOut, submitPost, submitAnnotation, selectSentence, sentenceHasNote, toggleRole,
            handleUpload, logEvent,
            // 二级回复相关
            replyTo, submitReply, replyTargetId, replyContent
        };
    }
}).mount('#app');