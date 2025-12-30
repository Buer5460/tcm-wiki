// 🔴 请替换下面两行引号里的内容
const SUPABASE_URL = 'https://pjapxlgzcorialyucjxt.supabase.co';
const SUPABASE_KEY = 'sb_publishable_lXi7y3DBqcrMzyMXYpChnQ_F3Ne3UEF';

const { createClient } = supabase;
const sb = createClient(SUPABASE_URL, SUPABASE_KEY);
const { createApp, ref, computed, onMounted } = Vue;

createApp({
    setup() {
        const currentView = ref('home');
        const user = ref(null);
        const profile = ref(null);
        const books = ref([]);
        const posts = ref([]);
        
        // 论坛分类
        const categories = ['偏方', '中医师推荐', '药材', '食疗', '书籍推荐'];
        const currentCat = ref('偏方');
        const filteredPosts = computed(()=> posts.value.filter(p=>p.category === currentCat.value));

        // 交互状态
        const showAuthModal = ref(false);
        const showPostModal = ref(false);
        const isRegister = ref(false);
        const auth = ref({email:'', password:'', username:''});
        const authMsg = ref('');
        const uploadStatus = ref('');
        const newPost = ref({title:'', content:'', category:''});

        onMounted(async ()=>{
            const { data } = await sb.auth.getSession();
            if(data.session) {
                user.value = data.session.user;
                fetchProfile(user.value.id);
            }
            fetchBooks();
            fetchPosts();
        });

        // 核心功能
        async function fetchProfile(uid) {
            const { data } = await sb.from('profiles').select('*').eq('id', uid).single();
            if(data) profile.value = data;
        }

        async function handleAuth() {
            try {
                if(isRegister.value) {
                    const { error } = await sb.auth.signUp({
                        email: auth.value.email, password: auth.value.password,
                        options: { data: { username: auth.value.username } }
                    });
                    if(!error) { alert('注册成功！'); isRegister.value=false; }
                    else authMsg.value = error.message;
                } else {
                    const { data, error } = await sb.auth.signInWithPassword(auth.value);
                    if(!error) { 
                        user.value = data.user; 
                        fetchProfile(user.value.id); 
                        showAuthModal.value=false; 
                    } else authMsg.value = error.message;
                }
            } catch(e){ authMsg.value="错误"; }
        }

        async function handleUpload(e) {
            const file = e.target.files[0];
            if(!file) return;
            uploadStatus.value = "上传中...";
            const path = `${Date.now()}_${file.name}`;
            
            // 1. 上传文件
            const { error } = await sb.storage.from('books').upload(path, file);
            if(error) { uploadStatus.value="上传失败"; return; }
            
            // 2. 获取链接
            const { data } = sb.storage.from('books').getPublicUrl(path);
            
            // 3. 存入数据库
            await sb.from('books').insert({
                title: file.name, file_url: data.publicUrl, 
                uploader_id: user.value.id, uploader_name: profile.value.username
            });
            
            // 4. 加分
            await sb.from('profiles').update({points: (profile.value.points||0)+20}).eq('id', user.value.id);
            uploadStatus.value = "上传成功 (+20分)";
            fetchBooks();
        }

        async function submitPost() {
            if(!newPost.value.title) return alert('请写标题');
            await sb.from('posts').insert({
                title: newPost.value.title, content: newPost.value.content, 
                category: newPost.value.category, author_id: user.value.id, 
                author_name: profile.value.username
            });
            await sb.from('profiles').update({points: (profile.value.points||0)+5}).eq('id', user.value.id);
            alert('发布成功 (+5分)');
            showPostModal.value=false;
            fetchPosts();
        }

        async function deletePost(id) {
            if(confirm('确定删除?')) {
                await sb.from('posts').delete().eq('id', id);
                fetchPosts();
            }
        }

        async function fetchBooks() {
            const { data } = await sb.from('books').select('*');
            books.value = data;
        }
        async function fetchPosts() {
            const { data } = await sb.from('posts').select('*');
            posts.value = data;
        }
        function signOut() {
            sb.auth.signOut(); user.value=null; profile.value=null;
        }

        return {
            currentView, user, profile, books, filteredPosts, posts,
            categories, currentCat, showAuthModal, showPostModal, isRegister, auth, authMsg,
            uploadStatus, newPost,
            handleAuth, signOut, handleUpload, submitPost, deletePost
        };
    }
}).mount('#app');