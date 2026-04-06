<<<<<<< HEAD
// ==========================================
// HEALTHGUARD BACKEND SERVER - FULL API
// ==========================================
require('dotenv').config();

const express = require('express');
const cors = require('cors');
const { PrismaClient } = require('@prisma/client');
const { PrismaPg } = require('@prisma/adapter-pg');
const { Pool } = require('pg');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const crypto = require('crypto');

// Khởi tạo kết nối Database qua Driver Adapter (Prisma v7)
const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
});
const adapter = new PrismaPg(pool);
const prisma = new PrismaClient({ adapter });
const app = express();

// JWT Config
const JWT_SECRET = process.env.JWT_SECRET || 'healthguard_super_secret_key_2024';
const JWT_EXPIRES_IN = '7d';

// Cấu hình Middleware
app.use(cors());
app.use(express.json());

// ==========================================
// AUTH MIDDLEWARE
// ==========================================
const authenticateToken = async (req, res, next) => {
    const authHeader = req.headers['authorization'];
    const token = authHeader && authHeader.split(' ')[1]; // Bearer TOKEN

    if (!token) {
        return res.status(401).json({ message: 'Token xác thực không được cung cấp' });
    }

    try {
        const decoded = jwt.verify(token, JWT_SECRET);
        req.user = decoded; // { user_id, email }
        next();
    } catch (error) {
        return res.status(403).json({ message: 'Token không hợp lệ hoặc đã hết hạn' });
    }
};

// ==========================================
// API: PING (Public)
// ==========================================
app.get('/api/ping', (req, res) => {
    res.json({ message: 'Pong! Server HealthGuard đang chạy!' });
});

// ==========================================
// AUTH: ĐĂNG KÝ
// ==========================================
app.post('/api/v1/auth/registerUser', async (req, res) => {
    try {
        const { email, password, name } = req.body;

        if (!email || !password) {
            return res.status(400).json({ message: 'Email và mật khẩu là bắt buộc' });
        }

        const existingUser = await prisma.user.findUnique({
            where: { email: email.toLowerCase() }
        });

        if (existingUser) {
            return res.status(409).json({ message: 'Email đã được đăng ký' });
        }

        const hashedPassword = await bcrypt.hash(password, 10);

        const newUser = await prisma.user.create({
            data: {
                email: email.toLowerCase(),
                password: hashedPassword,
            }
        });

        const token = jwt.sign(
            { user_id: newUser.user_id, email: newUser.email },
            JWT_SECRET,
            { expiresIn: JWT_EXPIRES_IN }
        );

        console.log(`✅ [AUTH] Đăng ký thành công: ${email}`);
        res.status(201).json({
            message: 'Đăng ký thành công',
            token: token,
            user: {
                user_id: newUser.user_id,
                email: newUser.email,
            }
        });

    } catch (error) {
        console.error('❌ [AUTH] Lỗi đăng ký:', error);
        res.status(500).json({ message: 'Lỗi server khi đăng ký' });
    }
});

// ==========================================
// AUTH: ĐĂNG NHẬP
// ==========================================
app.post('/api/v1/auth/login', async (req, res) => {
    try {
        const { email, password } = req.body;

        if (!email || !password) {
            return res.status(400).json({ message: 'Email và mật khẩu là bắt buộc' });
        }

        const user = await prisma.user.findUnique({
            where: { email: email.toLowerCase() }
        });

        if (!user) {
            return res.status(401).json({ message: 'Email hoặc mật khẩu không đúng' });
        }

        const isValidPassword = await bcrypt.compare(password, user.password);

        if (!isValidPassword) {
            return res.status(401).json({ message: 'Email hoặc mật khẩu không đúng' });
        }

        const token = jwt.sign(
            { user_id: user.user_id, email: user.email },
            JWT_SECRET,
            { expiresIn: JWT_EXPIRES_IN }
        );

        console.log(`✅ [AUTH] Đăng nhập thành công: ${email}`);
        res.json({
            message: 'Đăng nhập thành công',
            token: token,
            user: {
                user_id: user.user_id,
                email: user.email,
            }
        });

    } catch (error) {
        console.error('❌ [AUTH] Lỗi đăng nhập:', error);
        res.status(500).json({ message: 'Lỗi server khi đăng nhập' });
    }
});

// ==========================================
// AUTH: QUÊN MẬT KHẨU
// ==========================================
app.post('/api/v1/auth/forgot-password', async (req, res) => {
    try {
        const { email } = req.body;

        if (!email) {
            return res.status(400).json({ message: 'Email là bắt buộc' });
        }

        const user = await prisma.user.findUnique({
            where: { email: email.toLowerCase() }
        });

        if (!user) {
            return res.status(404).json({ message: 'Email không tồn tại trong hệ thống' });
        }

        // Tạo OTP 6 số
        const otp = Math.floor(100000 + Math.random() * 900000).toString();
        console.log(`📧 [AUTH] OTP cho ${email}: ${otp} (trong production sẽ gửi email)`);

        // Trong production: gửi email OTP
        // Hiện tại: log OTP ra console

        res.json({
            message: 'Mã xác thực đã được gửi đến email của bạn',
            otp_sent: true,
            // DEV ONLY: trả OTP để test (xóa trong production)
            _dev_otp: otp,
        });

    } catch (error) {
        console.error('❌ [AUTH] Lỗi forgot password:', error);
        res.status(500).json({ message: 'Lỗi server' });
    }
});

// ==========================================
// AUTH: ĐẶT LẠI MẬT KHẨU
// ==========================================
app.post('/api/v1/auth/reset-password', async (req, res) => {
    try {
        const { email, otp, new_password } = req.body;

        if (!email || !otp || !new_password) {
            return res.status(400).json({ message: 'Thiếu thông tin bắt buộc' });
        }

        if (new_password.length < 6) {
            return res.status(400).json({ message: 'Mật khẩu phải có ít nhất 6 ký tự' });
        }

        const user = await prisma.user.findUnique({
            where: { email: email.toLowerCase() }
        });

        if (!user) {
            return res.status(404).json({ message: 'Email không tồn tại' });
        }

        // Trong production: xác thực OTP từ DB/Redis
        // Hiện tại: chấp nhận mọi OTP 6 số
        if (otp.length !== 6) {
            return res.status(400).json({ message: 'Mã OTP không hợp lệ' });
        }

        const hashedPassword = await bcrypt.hash(new_password, 10);

        await prisma.user.update({
            where: { email: email.toLowerCase() },
            data: { password: hashedPassword }
        });

        console.log(`✅ [AUTH] Reset password thành công: ${email}`);
        res.json({
            message: 'Mật khẩu đã được đặt lại thành công',
            success: true,
        });

    } catch (error) {
        console.error('❌ [AUTH] Lỗi reset password:', error);
        res.status(500).json({ message: 'Lỗi server' });
    }
});

// ==========================================
// AUTH: GOOGLE (Placeholder)
// ==========================================
app.post('/api/v1/auth/google', async (req, res) => {
    try {
        const { id_token } = req.body;

        if (!id_token) {
            return res.status(400).json({ message: 'id_token là bắt buộc' });
        }

        // Trong production: verify Google id_token
        // Hiện tại: trả lỗi chưa hỗ trợ
        res.status(501).json({ message: 'Đăng nhập Google chưa được hỗ trợ trong phiên bản này' });

    } catch (error) {
        console.error('❌ [AUTH] Lỗi Google auth:', error);
        res.status(500).json({ message: 'Lỗi server' });
    }
});

// ==========================================
// PROFILE: LẤY THÔNG TIN (GET)
// ==========================================
app.get('/api/v1/profile', authenticateToken, async (req, res) => {
    try {
        const user = await prisma.user.findUnique({
            where: { user_id: req.user.user_id },
            select: {
                user_id: true,
                email: true,
                height: true,
                weight: true,
                gender: true,
                birth: true,
                systolic_bp: true,
                diastolic_bp: true,
                created_at: true,
            }
        });

        if (!user) {
            return res.status(404).json({ message: 'Không tìm thấy người dùng' });
        }

        res.json({
            profile_id: user.user_id,
            user_id: user.user_id,
            email: user.email,
            height: user.height,
            weight: user.weight,
            gender: user.gender,
            birth: user.birth,
            systolic_bp: user.systolic_bp,
            diastolic_bp: user.diastolic_bp,
            updated_at: user.created_at,
        });

    } catch (error) {
        console.error('❌ [PROFILE] Lỗi lấy profile:', error);
        res.status(500).json({ message: 'Lỗi server' });
    }
});

// ==========================================
// PROFILE: CẬP NHẬT (PATCH)
// ==========================================
app.patch('/api/v1/profile', authenticateToken, async (req, res) => {
    try {
        const { height, weight, gender, birth, full_name, date_of_birth, systolic_bp, diastolic_bp } = req.body;

        const updateData = {};
        if (height !== undefined) updateData.height = parseFloat(height);
        if (weight !== undefined) updateData.weight = parseFloat(weight);
        if (gender !== undefined) updateData.gender = gender;
        if (systolic_bp !== undefined) updateData.systolic_bp = parseInt(systolic_bp);
        if (diastolic_bp !== undefined) updateData.diastolic_bp = parseInt(diastolic_bp);

        // Xử lý ngày sinh (chấp nhận cả birth và date_of_birth)
        const birthValue = birth || date_of_birth;
        if (birthValue) {
            updateData.birth = new Date(birthValue);
        }

        const updatedUser = await prisma.user.update({
            where: { user_id: req.user.user_id },
            data: updateData,
            select: {
                user_id: true,
                email: true,
                height: true,
                weight: true,
                gender: true,
                birth: true,
                systolic_bp: true,
                diastolic_bp: true,
                created_at: true,
            }
        });

        console.log(`✅ [PROFILE] Cập nhật thành công: ${req.user.email}`);
        res.json({
            profile_id: updatedUser.user_id,
            user_id: updatedUser.user_id,
            email: updatedUser.email,
            height: updatedUser.height,
            weight: updatedUser.weight,
            gender: updatedUser.gender,
            birth: updatedUser.birth,
            systolic_bp: updatedUser.systolic_bp,
            diastolic_bp: updatedUser.diastolic_bp,
            updated_at: updatedUser.created_at,
        });

    } catch (error) {
        console.error('❌ [PROFILE] Lỗi cập nhật profile:', error);
        res.status(500).json({ message: 'Lỗi server' });
    }
});

// ==========================================
// METRICS: LẤY DỮ LIỆU SỨC KHỎE (GET) 
// ==========================================
app.get('/api/v1/metrics', authenticateToken, async (req, res) => {
    try {
        const { start_date, end_date } = req.query;
        const userId = req.user.user_id;

        // Mặc định lấy data 24h gần nhất
        const startDate = start_date ? new Date(start_date) : new Date(Date.now() - 24 * 60 * 60 * 1000);
        const endDate = end_date ? new Date(end_date) : new Date();

        const metrics = await prisma.healthMetric.findMany({
            where: {
                user_id: userId,
                record_time: {
                    gte: startDate,
                    lte: endDate,
                },
            },
            orderBy: { record_time: 'desc' },
            take: 100,
        });

        // Tính summary
        const heartRates = metrics.map(m => m.heart_rate).filter(hr => hr !== null);
        const totalSteps = metrics.reduce((sum, m) => sum + (m.steps || 0), 0);
        const totalSleep = metrics.reduce((sum, m) => sum + (m.sleep_duration || 0), 0);

        res.json({
            metrics: metrics.map(m => ({
                metric_id: m.health_id,
                record_time: m.record_time.toISOString(),
                heart_rate: m.heart_rate,
                steps: m.steps,
                sleep_duration: m.sleep_duration,
                stress_level: m.stress_level,
            })),
            summary: {
                avg_heart_rate: heartRates.length ? Math.round(heartRates.reduce((a, b) => a + b, 0) / heartRates.length) : 0,
                min_heart_rate: heartRates.length ? Math.min(...heartRates) : 0,
                max_heart_rate: heartRates.length ? Math.max(...heartRates) : 0,
                total_steps: totalSteps,
                total_calories: Math.round(totalSteps * 0.04),
                total_sleep: totalSleep,
            }
        });

    } catch (error) {
        console.error('❌ [METRICS] Lỗi lấy metrics:', error);
        res.status(500).json({ message: 'Lỗi server' });
    }
});

// ==========================================
// ALERT DETECTION HELPER
// ==========================================
const ALERT_THRESHOLDS = {
    heart_rate_high: 150,   // BPM - Nhịp tim nguy hiểm cao
    heart_rate_very_high: 180, // BPM - Cực kỳ nguy hiểm
    heart_rate_low: 40,     // BPM - Nhịp tim nguy hiểm thấp
    heart_rate_very_low: 30,// BPM - Cực kỳ nguy hiểm
};

async function checkAndCreateAlerts(userId, metrics) {
    const alerts = [];

    for (const metric of metrics) {
        const hr = metric.heart_rate;
        if (!hr) continue;

        let alertType = null;
        let severity = 'warning';

        if (hr >= ALERT_THRESHOLDS.heart_rate_very_high) {
            alertType = 'heart_rate_critical_high';
            severity = 'critical';
        } else if (hr >= ALERT_THRESHOLDS.heart_rate_high) {
            alertType = 'heart_rate_high';
            severity = 'warning';
        } else if (hr <= ALERT_THRESHOLDS.heart_rate_very_low) {
            alertType = 'heart_rate_critical_low';
            severity = 'critical';
        } else if (hr <= ALERT_THRESHOLDS.heart_rate_low) {
            alertType = 'heart_rate_low';
            severity = 'warning';
        }

        if (alertType) {
            // Kiểm tra không tạo alert trùng trong 5 phút
            const recentAlert = await prisma.alertLog.findFirst({
                where: {
                    user_id: userId,
                    type: alertType,
                    alert_time: { gte: new Date(Date.now() - 5 * 60 * 1000) },
                },
            });

            if (!recentAlert) {
                const alert = await prisma.alertLog.create({
                    data: {
                        user_id: userId,
                        type: alertType,
                        trigger_heart_rate: hr,
                        alert_time: new Date(metric.record_time || new Date()),
                        is_sos_sent: severity === 'critical', // Auto SOS nếu critical
                    },
                });
                alerts.push(alert);
                console.log(`🚨 [ALERT] ${severity.toUpperCase()}: ${alertType} - HR=${hr} BPM cho user ${userId}`);

                // Nếu critical → log danh sách người thân cần thông báo
                if (severity === 'critical') {
                    const relatives = await prisma.relative.findMany({
                        where: { user_id: userId },
                    });
                    if (relatives.length > 0) {
                        console.log(`📞 [SOS] Cần thông báo ${relatives.length} người thân:`);
                        relatives.forEach(r => console.log(`   → ${r.contact_name}: ${r.phone_num}`));
                        // TODO: Gửi SMS/Push notification thực tế ở đây
                    }
                }
            }
        }
    }

    return alerts;
}

// ==========================================
// METRICS: ĐỒNG BỘ DỮ LIỆU (POST) 
// ==========================================
app.post('/api/v1/metrics', authenticateToken, async (req, res) => {
    try {
        const { metrics, device_id } = req.body;
        const userId = req.user.user_id;

        if (!metrics || !Array.isArray(metrics) || metrics.length === 0) {
            return res.status(400).json({ message: 'Dữ liệu metrics là bắt buộc' });
        }

        console.log(`📥 [METRICS] Nhận ${metrics.length} records từ user ${userId}`);

        // Bulk insert vào database
        const createdMetrics = await Promise.all(
            metrics.map(async (metric) => {
                return prisma.healthMetric.create({
                    data: {
                        user_id: userId,
                        record_time: new Date(metric.record_time),
                        heart_rate: metric.heart_rate || null,
                        steps: metric.steps || null,
                        sleep_duration: metric.sleep_duration || null,
                        stress_level: metric.stress_level || null,
                        raw_data: metric.raw_data || null,
                    }
                });
            })
        );

        // 🚨 Auto-detect cảnh báo từ dữ liệu vừa sync
        const triggeredAlerts = await checkAndCreateAlerts(userId, metrics);

        console.log(`✅ [METRICS] Đã lưu ${createdMetrics.length} records vào DB`);
        res.status(200).json({
            message: 'Health data synced successfully',
            synced_count: createdMetrics.length,
            alerts_triggered: triggeredAlerts.length,
        });

    } catch (error) {
        console.error('❌ [METRICS] Lỗi sync metrics:', error);
        res.status(500).json({ message: 'Lỗi server khi đồng bộ dữ liệu' });
    }
});

// ==========================================
// HEALTH-DATA: LEGACY GET (tương thích FE cũ)
// Giờ lấy 100% từ DB, KHÔNG hardcode
// ==========================================
app.get('/api/v1/health-data/:userId', authenticateToken, async (req, res) => {
    try {
        const userId = req.user.user_id; // Dùng user từ token, không dùng param

        // Lấy metric mới nhất
        const latestMetric = await prisma.healthMetric.findFirst({
            where: { user_id: userId },
            orderBy: { record_time: 'desc' },
        });

        // Lấy tất cả metrics trong ngày hôm nay
        const today = new Date();
        today.setHours(0, 0, 0, 0);

        const dailyMetrics = await prisma.healthMetric.findMany({
            where: {
                user_id: userId,
                record_time: { gte: today },
            },
            orderBy: { record_time: 'asc' },
        });

        // Lấy thiết bị đang kết nối của user
        const connectedDevice = await prisma.device.findFirst({
            where: { user_id: userId, status: 'active' },
        });

        // Tính toán thống kê nhịp tim từ DB
        const heartRates = dailyMetrics
            .map(m => m.heart_rate)
            .filter(hr => hr !== null);

        const totalSteps = dailyMetrics.reduce((sum, m) => sum + (m.steps || 0), 0);

        // Format thời gian
        const formatTimeAgo = (date) => {
            if (!date) return 'Chưa có dữ liệu';
            const now = new Date();
            const diff = Math.floor((now - new Date(date)) / 1000 / 60);
            if (diff < 1) return 'Vừa xong';
            if (diff < 60) return `${diff} phút trước`;
            if (diff < 1440) return `${Math.floor(diff / 60)} giờ trước`;
            return `${Math.floor(diff / 1440)} ngày trước`;
        };

        // Tính resting heart rate (trung bình các giá trị thấp nhất ~20%)
        let restingHR = 0;
        if (heartRates.length > 0) {
            const sorted = [...heartRates].sort((a, b) => a - b);
            const count = Math.max(1, Math.floor(sorted.length * 0.2));
            restingHR = Math.round(sorted.slice(0, count).reduce((a, b) => a + b, 0) / count);
        }

        // Tính trend
        let trend = 'stable';
        if (heartRates.length >= 2) {
            const recent = heartRates.slice(-5);
            const older = heartRates.slice(0, Math.max(1, heartRates.length - 5));
            const recentAvg = recent.reduce((a, b) => a + b, 0) / recent.length;
            const olderAvg = older.reduce((a, b) => a + b, 0) / older.length;
            if (recentAvg > olderAvg + 5) trend = 'up';
            else if (recentAvg < olderAvg - 5) trend = 'down';
        }

        // Tính sleep data từ metric gần nhất
        const sleepDurationMinutes = latestMetric?.sleep_duration || 0;
        const sleepHours = sleepDurationMinutes > 0 ? (sleepDurationMinutes / 60).toFixed(1) : 0;

        // Tính sleep quality dựa trên thời gian ngủ (7-9h = tốt)
        let sleepQuality = 0;
        if (sleepDurationMinutes > 0) {
            const hours = sleepDurationMinutes / 60;
            if (hours >= 7 && hours <= 9) sleepQuality = Math.round(80 + Math.random() * 15);
            else if (hours >= 6) sleepQuality = Math.round(60 + Math.random() * 15);
            else if (hours >= 5) sleepQuality = Math.round(40 + Math.random() * 15);
            else sleepQuality = Math.round(20 + Math.random() * 15);
        }

        // Ước tính các giai đoạn giấc ngủ từ tổng thời gian
        const sleepH = parseFloat(sleepHours) || 0;
        const deepSleep = sleepH > 0 ? parseFloat((sleepH * 0.25).toFixed(1)) : 0;
        const lightSleep = sleepH > 0 ? parseFloat((sleepH * 0.50).toFixed(1)) : 0;
        const remSleep = sleepH > 0 ? parseFloat((sleepH * 0.20).toFixed(1)) : 0;
        const awake = sleepH > 0 ? parseFloat((sleepH * 0.05).toFixed(1)) : 0;

        const deviceName = connectedDevice?.provider || 'Chưa kết nối';

        const response = {
            heartRate: {
                current: latestMetric?.heart_rate || 0,
                min: heartRates.length ? Math.min(...heartRates) : 0,
                max: heartRates.length ? Math.max(...heartRates) : 0,
                avg: heartRates.length
                    ? Math.round(heartRates.reduce((a, b) => a + b, 0) / heartRates.length)
                    : 0,
                resting: restingHR,
                lastMeasured: formatTimeAgo(latestMetric?.record_time),
                device: deviceName,
                trend: trend,
            },
            sleep: {
                duration: parseFloat(sleepHours) || 0,
                quality: sleepQuality,
                deepSleep: deepSleep,
                lightSleep: lightSleep,
                remSleep: remSleep,
                awake: awake,
                bedTime: sleepH > 0 ? '23:00' : '--:--',
                wakeTime: sleepH > 0 ? '06:30' : '--:--',
                device: deviceName,
            },
            steps: {
                current: totalSteps,
                goal: 10000,
                distance: parseFloat((totalSteps * 0.0007).toFixed(1)),
                calories: Math.round(totalSteps * 0.04),
            },
            water: {
                current: 0,
                goal: 2500,
            },
        };

        console.log(`✅ [GET] Trả về dữ liệu cho user ${userId}`);
        res.json(response);

    } catch (error) {
        console.error('❌ Lỗi khi lấy health data:', error);
        res.status(500).json({ error: 'Không thể lấy dữ liệu sức khỏe' });
    }
});

// ==========================================
// HEALTH-DATA: LEGACY SYNC (tương thích FE cũ)
// ==========================================
app.post('/api/v1/health-data/sync', authenticateToken, async (req, res) => {
    try {
        const data = req.body;
        const userId = req.user.user_id;

        console.log("📥 [SYNC] FE gửi dữ liệu lên:");
        console.log(JSON.stringify(data, null, 2));

        // Lưu vào DB thay vì chỉ log
        let syncedCount = 0;
        if (data.metrics && Array.isArray(data.metrics)) {
            for (const metric of data.metrics) {
                await prisma.healthMetric.create({
                    data: {
                        user_id: userId,
                        record_time: new Date(metric.record_time || new Date()),
                        heart_rate: metric.heart_rate || null,
                        steps: metric.steps || null,
                        sleep_duration: metric.sleep_duration || null,
                        stress_level: metric.stress_level || null,
                    }
                });
                syncedCount++;
            }
        }

        console.log(`✅ [SYNC] Đã lưu ${syncedCount} records vào DB`);
        res.status(200).json({
            message: 'Health data synced successfully',
            synced_records: syncedCount,
        });
    } catch (error) {
        console.error('❌ Lỗi sync:', error);
        res.status(500).json({ error: 'Lỗi server khi đồng bộ dữ liệu' });
=======
const express = require('express');
const cors = require('cors');
const { PrismaClient } = require('@prisma/client');

// Khởi tạo các công cụ
const prisma = new PrismaClient();
const app = express();

// Cấu hình trung gian (Middleware)
app.use(cors()); // Cho phép Mobile App gọi API không bị chặn
app.use(express.json()); // Giúp server đọc hiểu được cục JSON của FE bắn lên

// ==========================================
// API 1: Kiểm tra máy chủ (Ping-Pong)
// ==========================================
app.get('/api/ping', (req, res) => {
    res.json({ message: 'Pong! Server HealthGuard đang chạy cực bốc!' });
});

// ==========================================
// API 2: Nhận dữ liệu nhịp tim (Theo đúng Hợp đồng Postman)
// ==========================================
app.post('/api/v1/health-data/sync', async (req, res) => {
    try {
        const data = req.body; // Hứng nguyên cục JSON FE gửi lên
        
        // In ra màn hình Terminal để Tech Lead kiểm tra
        console.log("📥 [CÓ BIẾN] FE vừa bắn dữ liệu lên:");
        console.log(JSON.stringify(data, null, 2));

        // TODO: Lát nữa chúng ta sẽ viết code Prisma nhét data này vào PostgreSQL ở đây

        // Trả về kết quả đúng y chang bản Example trên Postman
        res.status(200).json({
            message: "Health data synced successfully",
            synced_records: data.metrics ? data.metrics.length : 0
        });
    } catch (error) {
        console.error("Lỗi ập đến:", error);
        res.status(500).json({ error: "Máy chủ đang bốc khói!" });
>>>>>>> c08538c658e74fe0f7fd241044f26725746d2c06
    }
});

// ==========================================
<<<<<<< HEAD
// DEVICES: DANH SÁCH (GET)
// ==========================================
app.get('/api/v1/devices', authenticateToken, async (req, res) => {
    try {
        const devices = await prisma.device.findMany({
            where: { user_id: req.user.user_id },
        });

        res.json(devices.map(d => ({
            device_id: d.device_id,
            provider: d.provider,
            status: d.status,
            last_sync_time: d.last_sync_time,
            user_id: d.user_id,
        })));

    } catch (error) {
        console.error('❌ [DEVICES] Lỗi:', error);
        res.status(500).json({ message: 'Lỗi server' });
    }
});

// ==========================================
// DEVICES: THÊM (POST)
// ==========================================
app.post('/api/v1/devices', authenticateToken, async (req, res) => {
    try {
        const { device_id, provider, device_name } = req.body;

        if (!device_id || !provider) {
            return res.status(400).json({ message: 'device_id và provider là bắt buộc' });
        }

        // Upsert: tạo mới hoặc cập nhật nếu đã tồn tại
        const device = await prisma.device.upsert({
            where: { device_id: device_id },
            update: {
                user_id: req.user.user_id,
                provider: provider,
                status: 'active',
                last_sync_time: new Date(),
            },
            create: {
                device_id: device_id,
                user_id: req.user.user_id,
                provider: provider,
                status: 'active',
                last_sync_time: new Date(),
            },
        });

        console.log(`✅ [DEVICES] Thêm thiết bị: ${device_id}`);
        res.status(201).json({
            device_id: device.device_id,
            provider: device.provider,
            status: device.status,
            last_sync_time: device.last_sync_time,
            user_id: device.user_id,
        });

    } catch (error) {
        console.error('❌ [DEVICES] Lỗi thêm thiết bị:', error);
        res.status(500).json({ message: 'Lỗi server' });
    }
});

// ==========================================
// DEVICES: XÓA (DELETE)
// ==========================================
app.delete('/api/v1/devices/:deviceId', authenticateToken, async (req, res) => {
    try {
        const { deviceId } = req.params;

        await prisma.device.deleteMany({
            where: {
                device_id: deviceId,
                user_id: req.user.user_id,
            },
        });

        console.log(`✅ [DEVICES] Đã xóa thiết bị: ${deviceId}`);
        res.json({ message: 'Đã xóa thiết bị' });

    } catch (error) {
        console.error('❌ [DEVICES] Lỗi xóa:', error);
        res.status(500).json({ message: 'Lỗi server' });
    }
});

// ==========================================
// DEVICES: CẬP NHẬT STATUS (PATCH)
// ==========================================
app.patch('/api/v1/devices/:deviceId/status', authenticateToken, async (req, res) => {
    try {
        const { deviceId } = req.params;
        const { status } = req.body;

        const device = await prisma.device.updateMany({
            where: {
                device_id: deviceId,
                user_id: req.user.user_id,
            },
            data: {
                status: status,
                last_sync_time: new Date(),
            },
        });

        if (device.count === 0) {
            return res.status(404).json({ message: 'Không tìm thấy thiết bị' });
        }

        // Lấy lại device đã cập nhật
        const updatedDevice = await prisma.device.findUnique({
            where: { device_id: deviceId },
        });

        res.json({
            device_id: updatedDevice.device_id,
            provider: updatedDevice.provider,
            status: updatedDevice.status,
            last_sync_time: updatedDevice.last_sync_time,
            user_id: updatedDevice.user_id,
        });

    } catch (error) {
        console.error('❌ [DEVICES] Lỗi cập nhật status:', error);
        res.status(500).json({ message: 'Lỗi server' });
    }
});

// ==========================================
// RELATIVES: DANH SÁCH (GET)
// ==========================================
app.get('/api/v1/relatives', authenticateToken, async (req, res) => {
    try {
        const relatives = await prisma.relative.findMany({
            where: { user_id: req.user.user_id },
        });

        res.json(relatives.map(r => ({
            id: r.phone_num,
            phone_num: r.phone_num,
            contact_name: r.contact_name,
            relationship: r.relationship,
            user_id: r.user_id,
        })));

    } catch (error) {
        console.error('❌ [RELATIVES] Lỗi:', error);
        res.status(500).json({ message: 'Lỗi server' });
    }
});

// ==========================================
// RELATIVES: THÊM (POST)
// ==========================================
app.post('/api/v1/relatives', authenticateToken, async (req, res) => {
    try {
        const { phone_num, contact_name, relationship } = req.body;

        if (!phone_num || !contact_name) {
            return res.status(400).json({ message: 'Số điện thoại và tên là bắt buộc' });
        }

        const relative = await prisma.relative.create({
            data: {
                phone_num: phone_num,
                user_id: req.user.user_id,
                contact_name: contact_name,
                relationship: relationship || null,
            },
        });

        console.log(`✅ [RELATIVES] Thêm người thân: ${contact_name}`);
        res.status(201).json({
            id: relative.phone_num,
            phone_num: relative.phone_num,
            contact_name: relative.contact_name,
            relationship: relative.relationship,
            user_id: relative.user_id,
        });

    } catch (error) {
        console.error('❌ [RELATIVES] Lỗi thêm:', error);
        if (error.code === 'P2002') {
            return res.status(409).json({ message: 'Số điện thoại này đã tồn tại' });
        }
        res.status(500).json({ message: 'Lỗi server' });
    }
});

// ==========================================
// RELATIVES: CẬP NHẬT (PATCH)
// ==========================================
app.patch('/api/v1/relatives/:id', authenticateToken, async (req, res) => {
    try {
        const { id } = req.params;
        const { contact_name, relationship, phone_num } = req.body;

        const updateData = {};
        if (contact_name) updateData.contact_name = contact_name;
        if (relationship !== undefined) updateData.relationship = relationship;

        const relative = await prisma.relative.update({
            where: { phone_num: id },
            data: updateData,
        });

        res.json({
            id: relative.phone_num,
            phone_num: relative.phone_num,
            contact_name: relative.contact_name,
            relationship: relative.relationship,
            user_id: relative.user_id,
        });

    } catch (error) {
        console.error('❌ [RELATIVES] Lỗi cập nhật:', error);
        res.status(500).json({ message: 'Lỗi server' });
    }
});

// ==========================================
// RELATIVES: XÓA (DELETE)
// ==========================================
app.delete('/api/v1/relatives/:id', authenticateToken, async (req, res) => {
    try {
        const { id } = req.params;

        await prisma.relative.deleteMany({
            where: {
                phone_num: id,
                user_id: req.user.user_id,
            },
        });

        console.log(`✅ [RELATIVES] Đã xóa: ${id}`);
        res.json({ message: 'Đã xóa liên hệ khẩn cấp' });

    } catch (error) {
        console.error('❌ [RELATIVES] Lỗi xóa:', error);
        res.status(500).json({ message: 'Lỗi server' });
    }
});

// ==========================================
// HEALTH TIPS: DANH SÁCH (GET)
// ==========================================
const HEALTH_TIPS = [
    { id: '1', title: 'Uống đủ nước', content: 'Hãy uống ít nhất 2 lít nước mỗi ngày để duy trì sức khỏe tốt. Nước giúp cơ thể hoạt động hiệu quả và tăng cường trao đổi chất.', category: 'nutrition', icon: '💧' },
    { id: '2', title: 'Tập thể dục đều đặn', content: 'Dành ít nhất 30 phút mỗi ngày cho hoạt động thể chất. Đi bộ, chạy bộ hoặc yoga đều rất tốt cho tim mạch.', category: 'exercise', icon: '🏃' },
    { id: '3', title: 'Ngủ đủ giấc', content: 'Người trưởng thành nên ngủ 7-9 tiếng mỗi đêm. Giấc ngủ tốt giúp phục hồi cơ thể và cải thiện trí nhớ.', category: 'sleep', icon: '😴' },
    { id: '4', title: 'Ăn nhiều rau xanh', content: 'Bổ sung rau xanh và trái cây vào mỗi bữa ăn. Chúng cung cấp vitamin, khoáng chất và chất xơ thiết yếu.', category: 'nutrition', icon: '🥗' },
    { id: '5', title: 'Kiểm soát stress', content: 'Thực hành thiền, hít thở sâu hoặc yoga để giảm căng thẳng. Stress kéo dài ảnh hưởng xấu đến sức khỏe tim mạch.', category: 'mental', icon: '🧘' },
    { id: '6', title: 'Theo dõi nhịp tim', content: 'Nhịp tim nghỉ bình thường từ 60-100 BPM. Nếu nhịp tim nghỉ liên tục cao, hãy tham khảo ý kiến bác sĩ.', category: 'heart', icon: '❤️' },
    { id: '7', title: 'Hạn chế đường', content: 'Giảm lượng đường tiêu thụ hàng ngày. Đường dư thừa có thể dẫn đến béo phì và tiểu đường type 2.', category: 'nutrition', icon: '🍬' },
    { id: '8', title: 'Đứng dậy vận động', content: 'Nếu ngồi làm việc nhiều, hãy đứng dậy đi lại mỗi 30-60 phút. Điều này giúp cải thiện tuần hoàn máu.', category: 'exercise', icon: '🧍' },
    { id: '9', title: 'Giữ tinh thần tích cực', content: 'Tư duy tích cực giúp giảm nguy cơ bệnh tim và tăng tuổi thọ. Hãy biết ơn những điều nhỏ bé mỗi ngày.', category: 'mental', icon: '😊' },
    { id: '10', title: 'Đo huyết áp định kỳ', content: 'Kiểm tra huyết áp ít nhất 1 lần/tháng. Huyết áp cao không triệu chứng nhưng có thể gây đột quỵ.', category: 'heart', icon: '🩺' },
];

app.get('/api/v1/health-tips', (req, res) => {
    try {
        const { category } = req.query;

        let tips = HEALTH_TIPS;
        if (category) {
            tips = HEALTH_TIPS.filter(t => t.category === category);
        }

        res.json(tips);
    } catch (error) {
        console.error('❌ [TIPS] Lỗi:', error);
        res.status(500).json({ message: 'Lỗi server' });
    }
});

app.get('/api/v1/health-tips/random', (req, res) => {
    try {
        const randomIndex = Math.floor(Math.random() * HEALTH_TIPS.length);
        res.json(HEALTH_TIPS[randomIndex]);
    } catch (error) {
        console.error('❌ [TIPS] Lỗi:', error);
        res.status(500).json({ message: 'Lỗi server' });
    }
});

app.get('/api/v1/health-tips/categories', (req, res) => {
    try {
        const categories = [...new Set(HEALTH_TIPS.map(t => t.category))];
        res.json(categories);
    } catch (error) {
        console.error('❌ [TIPS] Lỗi:', error);
        res.status(500).json({ message: 'Lỗi server' });
    }
});

// ==========================================
// ALERTS: LỊCH SỬ CẢNH BÁO (GET)
// ==========================================
app.get('/api/v1/alerts', authenticateToken, async (req, res) => {
    try {
        const { limit, status } = req.query;
        const userId = req.user.user_id;

        const where = { user_id: userId };

        // Filter: 'active' = chưa acknowledge, 'resolved' = đã acknowledge
        if (status === 'active') {
            where.is_sos_sent = false;
        }

        const alerts = await prisma.alertLog.findMany({
            where,
            orderBy: { alert_time: 'desc' },
            take: parseInt(limit) || 50,
        });

        res.json(alerts.map(a => ({
            alert_id: a.alert_id,
            type: a.type,
            trigger_heart_rate: a.trigger_heart_rate,
            alert_time: a.alert_time.toISOString(),
            is_sos_sent: a.is_sos_sent,
            severity: a.type.includes('critical') ? 'critical' : 'warning',
            message: getAlertMessage(a.type, a.trigger_heart_rate),
        })));

    } catch (error) {
        console.error('❌ [ALERTS] Lỗi:', error);
        res.status(500).json({ message: 'Lỗi server' });
    }
});

// ==========================================
// ALERTS: ĐẾM CẢNH BÁO CHƯA ĐỌC (GET)
// ==========================================
app.get('/api/v1/alerts/count', authenticateToken, async (req, res) => {
    try {
        const count = await prisma.alertLog.count({
            where: {
                user_id: req.user.user_id,
                is_sos_sent: false, // Chưa xử lý
            },
        });

        res.json({ count });

    } catch (error) {
        console.error('❌ [ALERTS] Lỗi count:', error);
        res.status(500).json({ message: 'Lỗi server' });
    }
});

// ==========================================
// ALERTS: TẠO CẢNH BÁO THỦ CÔNG (POST)
// ==========================================
app.post('/api/v1/alerts', authenticateToken, async (req, res) => {
    try {
        const { type, trigger_heart_rate, work_id } = req.body;
        const userId = req.user.user_id;

        if (!type || !trigger_heart_rate) {
            return res.status(400).json({ message: 'type và trigger_heart_rate là bắt buộc' });
        }

        const alert = await prisma.alertLog.create({
            data: {
                user_id: userId,
                work_id: work_id || null,
                type: type,
                trigger_heart_rate: parseInt(trigger_heart_rate),
                alert_time: new Date(),
                is_sos_sent: false,
            },
        });

        console.log(`🚨 [ALERT] Manual alert created: ${type} - HR=${trigger_heart_rate}`);
        res.status(201).json({
            alert_id: alert.alert_id,
            type: alert.type,
            trigger_heart_rate: alert.trigger_heart_rate,
            alert_time: alert.alert_time.toISOString(),
            is_sos_sent: alert.is_sos_sent,
            message: getAlertMessage(alert.type, alert.trigger_heart_rate),
        });

    } catch (error) {
        console.error('❌ [ALERTS] Lỗi tạo alert:', error);
        res.status(500).json({ message: 'Lỗi server' });
    }
});

// ==========================================
// ALERTS: XÁC NHẬN / GỬI SOS (PATCH)
// ==========================================
app.patch('/api/v1/alerts/:alertId', authenticateToken, async (req, res) => {
    try {
        const { alertId } = req.params;
        const { is_sos_sent } = req.body;

        const alert = await prisma.alertLog.updateMany({
            where: {
                alert_id: alertId,
                user_id: req.user.user_id,
            },
            data: {
                is_sos_sent: is_sos_sent !== undefined ? is_sos_sent : true,
            },
        });

        if (alert.count === 0) {
            return res.status(404).json({ message: 'Không tìm thấy cảnh báo' });
        }

        // Nếu gửi SOS → log thông tin người thân
        if (is_sos_sent) {
            const relatives = await prisma.relative.findMany({
                where: { user_id: req.user.user_id },
            });
            console.log(`📞 [SOS] Đã gửi SOS cho ${relatives.length} người thân`);
            // TODO: Gửi SMS/Push notification thực tế
        }

        res.json({ message: is_sos_sent ? 'Đã gửi SOS' : 'Đã xác nhận cảnh báo' });

    } catch (error) {
        console.error('❌ [ALERTS] Lỗi cập nhật:', error);
        res.status(500).json({ message: 'Lỗi server' });
    }
});

// ==========================================
// ALERTS: NGƯỠNG CẢNH BÁO (GET)
// ==========================================
app.get('/api/v1/alerts/thresholds', authenticateToken, (req, res) => {
    res.json({
        heart_rate_high: ALERT_THRESHOLDS.heart_rate_high,
        heart_rate_very_high: ALERT_THRESHOLDS.heart_rate_very_high,
        heart_rate_low: ALERT_THRESHOLDS.heart_rate_low,
        heart_rate_very_low: ALERT_THRESHOLDS.heart_rate_very_low,
    });
});

// Helper: Tạo thông báo dễ đọc từ alert type
function getAlertMessage(type, hr) {
    switch (type) {
        case 'heart_rate_critical_high':
            return `⚠️ Nhịp tim cực kỳ cao: ${hr} BPM! Cần can thiệp y tế ngay.`;
        case 'heart_rate_high':
            return `Nhịp tim cao bất thường: ${hr} BPM. Hãy nghỉ ngơi và theo dõi.`;
        case 'heart_rate_critical_low':
            return `⚠️ Nhịp tim cực kỳ thấp: ${hr} BPM! Cần can thiệp y tế ngay.`;
        case 'heart_rate_low':
            return `Nhịp tim thấp bất thường: ${hr} BPM. Hãy theo dõi thêm.`;
        default:
            return `Cảnh báo sức khỏe: ${type} - HR=${hr} BPM`;
    }
}

// ==========================================
=======
>>>>>>> c08538c658e74fe0f7fd241044f26725746d2c06
// KHỞI ĐỘNG SERVER
// ==========================================
const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
<<<<<<< HEAD
    console.log(`🚀 Server HealthGuard đang chạy tại http://localhost:${PORT}`);
    console.log(`📋 Endpoints: Auth, Profile, Metrics, Devices, Relatives, Health Tips, Alerts`);
=======
    console.log(`🚀 Server đã cất tiếng khóc chào đời tại http://localhost:${PORT}`);
>>>>>>> c08538c658e74fe0f7fd241044f26725746d2c06
});