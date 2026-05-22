const express = require('express');
const path = require('path');
const session = require('express-session');
const flash = require('connect-flash');
const dotenv = require('dotenv');
const { generarInformeDetallado } = require('./controllers/inspeccionPdfController');

// Logging para debug
console.log('🚗 Iniciando servidor de inspección vehicular');
console.log('📁 Directorio actual:', __dirname);
console.log('🔄 NODE_ENV:', process.env.NODE_ENV);
console.log('🗄️  Base de datos:', process.env.DB_NAME);

// Importar modelo de base de datos
const db = require('./models/database');
const { isAuthenticated, hasRole, isJefeOperativo } = require('./middleware/auth');

// Configurar variables de entorno
dotenv.config();

const app = express();
const PORT = process.env.PORT || 4000;

// ============================================
// MIDDLEWARE
// ============================================

// Middleware básico
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(express.static(path.join(__dirname, 'public')));

// Configurar sesiones
app.use(session({
    secret: process.env.SESSION_SECRET || 'inspeccion_secret_2026',
    resave: false,
    saveUninitialized: false,
    cookie: { 
        maxAge: 24 * 60 * 60 * 1000,
        secure: false
    }
}));

// Flash messages (debe ir después de session)
app.use(flash());

// Configurar motor de vistas EJS
app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));

// Middleware para variables globales
app.use((req, res, next) => {
    res.locals.appName = process.env.APP_NAME || 'Sistema de Inspección Vehicular';
    res.locals.appVersion = process.env.APP_VERSION || '2.0';
    res.locals.formatoCodigo = process.env.FORMATO_CODIGO || 'GTH-F-75';
    res.locals.currentYear = new Date().getFullYear();
    res.locals.user = req.session.user || null;
    res.locals.currentPath = req.path;
    res.locals.successMessage = req.flash('success');
    res.locals.errorMessage = req.flash('error');
    next();
});

// ============================================
// RUTAS PÚBLICAS
// ============================================

// Ruta de inicio
app.get('/', (req, res) => {
    res.render('pages/index', {
        title: 'Inicio - Sistema de Inspección Vehicular'
    });
});

// ============================================
// RUTAS DE AUTENTICACIÓN
// ============================================

app.post('/auth/login', async (req, res) => {
    const { username, password } = req.body;
    console.log('🔐 Intento de login para usuario:', username);
    
    try {
        const [users] = await db.pool.execute(
            'SELECT * FROM usuarios WHERE username = ? AND activo = 1',
            [username]
        );
        
        console.log('🔍 Usuarios encontrados:', users.length);
        
        if (users.length === 0) {
            console.log('❌ Usuario no encontrado o inactivo:', username);
            return res.status(401).json({ 
                success: false, 
                message: 'Usuario no encontrado o inactivo' 
            });
        }
        
        const user = users[0];
        
        // Verificar contraseña
        if (password !== user.password) {
            console.log('❌ Contraseña incorrecta');
            return res.status(401).json({ 
                success: false, 
                message: 'Contraseña incorrecta' 
            });
        }
        
        console.log('✅ Contraseña correcta para:', user.username);
        
        // Crear sesión
        req.session.user = {
            id: user.id,
            username: user.username,
            nombre_completo: user.nombre_completo,
            email: user.email,
            rol: user.rol,
            departamento: user.departamento,
            telefono: user.telefono
        };
        
        console.log('🎉 Login exitoso. Sesión creada para:', req.session.user);
        
        await db.pool.execute(
            'UPDATE usuarios SET fecha_actualizacion = NOW() WHERE id = ?',
            [user.id]
        );
        
        res.json({ 
            success: true, 
            message: 'Login exitoso',
            user: req.session.user
        });
        
    } catch (error) {
        console.error('🔥 Error en login:', error);
        res.status(500).json({ 
            success: false, 
            message: 'Error del servidor: ' + error.message 
        });
    }
});

app.get('/auth/logout', (req, res) => {
    req.session.destroy((err) => {
        if (err) {
            console.error('Error al cerrar sesión:', err);
        }
        res.redirect('/');
    });
});

// ============================================
// RUTAS PROTEGIDAS - INSPECCIONES
// ============================================

// Nueva inspección (formulario de inicio de jornada)
app.get('/nueva-inspeccion', isAuthenticated, (req, res) => {
    if (req.session.user.rol === 'conductor') {
        res.render('pages/nueva-inspeccion', {
            title: 'Nueva Inspección Vehicular - Inicio de Jornada',
            user: req.session.user,
            esConductor: true
        });
    } else if (['admin', 'coordinador', 'supervisor'].includes(req.session.user.rol)) {
        res.render('pages/nueva-inspeccion', {
            title: 'Nueva Inspección Vehicular - Inicio de Jornada',
            user: req.session.user,
            esConductor: false
        });
    } else {
        res.status(403).render('pages/403', {
            title: 'Acceso Denegado',
            message: 'No tienes permisos para crear inspecciones.'
        });
    }
});

// ============================================
// RUTA PARA VER VEHÍCULOS PENDIENTES DE SALIDA
// ============================================
app.get('/pendientes', isAuthenticated, async (req, res) => {
    try {
        console.log('🔍 Buscando inspecciones pendientes para cuenta compartida');
        
        // Buscamos todas las inspecciones que estén pendientes de salir
        const [pendientes] = await db.pool.execute(
            `SELECT id, codigo_inspeccion, placa, nombre_conductor, fecha_inspeccion, hora_inspeccion, kilometraje_entrada 
             FROM inspecciones 
             WHERE estado = 'pendiente' 
             AND (kilometraje_salida = 0 OR kilometraje_salida IS NULL)
             AND fecha_eliminacion IS NULL 
             ORDER BY created_at DESC`
        );
        
        res.render('pages/pendientes', {
            title: 'Vehículos Pendientes de Salida',
            user: req.session.user,
            appName: process.env.APP_NAME || 'Sistema de Inspección Vehicular',
            pendientes: pendientes
        });
        
    } catch (error) {
        console.error('🔥 Error buscando pendientes:', error);
        req.flash('error', 'Error al cargar los vehículos pendientes');
        res.redirect('/');
    }
});

// ============================================
// RUTA PARA INSPECCIÓN DE INICIO (POST)
// ============================================
app.post('/inspeccion/inicio', isAuthenticated, async (req, res) => {
    console.log('📋 Registrando inicio de jornada para:', req.body.placa);
    
    try {
        // Agregar usuario_id
        req.body.usuario_id = req.session.user.id;
        
        // Guardar solo con km entrada
        const result = await db.insertInspeccionInicio(req.body);
        
        if (result.success) {
            console.log('✅ Inicio de jornada registrado. ID:', result.id);
            
            // Guardar en sesión para referencia
            req.session.ultimaInspeccionId = result.id;
            req.session.ultimaInspeccionData = {
                placa: req.body.placa,
                conductor: req.body.nombre_conductor,
                codigo: result.codigo
            };
            
            req.flash('success', '✅ Inicio de jornada registrado exitosamente. Por favor registre el kilometraje de salida.');
            
            // IMPORTANTE: Redirigir directamente a la página para completar
            res.redirect(`/completar-inspeccion/${result.id}`);
        } else {
            throw new Error(result.message || 'Error al guardar');
        }
    } catch (error) {
        console.error('🔥 Error en inicio de jornada:', error);
        req.flash('error', 'Error al registrar inicio: ' + error.message);
        res.redirect('/nueva-inspeccion');
    }
});

// ============================================
// RUTA PARA VER FORMULARIO DE COMPLETAR (GET)
// ============================================
app.get('/inspeccion/completar/:id', isAuthenticated, async (req, res) => {
    try {
        console.log('🔍 Buscando inspección para completar ID:', req.params.id);
        
        const [inspecciones] = await db.pool.execute(
            'SELECT * FROM inspecciones WHERE id = ? AND fecha_eliminacion IS NULL',
            [req.params.id]
        );
        
        if (inspecciones.length === 0) {
            console.log('❌ Inspección no encontrada');
            req.flash('error', 'Inspección no encontrada');
            return res.redirect('/ver-inspecciones');
        }
        
        const inspeccion = inspecciones[0];
        
        // Verificar que sea el mismo conductor o tenga permisos
        if (inspeccion.nombre_conductor !== req.session.user.nombre_completo && 
            !['admin', 'coordinador'].includes(req.session.user.rol)) {
            console.log('❌ Sin permisos para completar esta inspección');
            req.flash('error', 'No tienes permiso para completar esta inspección');
            return res.redirect('/ver-inspecciones');
        }
        
        // Verificar que no tenga ya km de salida
        if (inspeccion.kilometraje_salida > 0) {
            console.log('⚠️ Inspección ya completada');
            req.flash('info', 'Esta inspección ya tiene registrado el kilometraje de salida');
            return res.redirect(`/inspecciones/${inspeccion.id}`);
        }
        
        console.log('✅ Mostrando formulario de completar para inspección:', inspeccion.id);
        
        res.render('pages/completar-inspeccion', {
            title: 'Completar Inspección - Registrar Kilometraje de Salida',
            inspeccion: inspeccion,
            user: req.session.user,
            appName: process.env.APP_NAME || 'Sistema de Inspección Vehicular',
            formatoCodigo: process.env.FORMATO_CODIGO || 'GTH-F-75',
            appVersion: process.env.APP_VERSION || '2.0',
            currentYear: new Date().getFullYear()
        });
        
    } catch (error) {
        console.error('🔥 Error cargando formulario de completar:', error);
        req.flash('error', 'Error al cargar el formulario');
        res.redirect('/ver-inspecciones');
    }
});

// ============================================
// RUTA PARA QUE EL CONDUCTOR COMPLETE INSPECCIÓN (GET) - CORREGIDA
// ============================================
app.get('/completar-inspeccion/:id', isAuthenticated, async (req, res) => {
    try {
        console.log('🔍 Conductor completando inspección ID:', req.params.id);
        
        const [inspecciones] = await db.pool.execute(
            'SELECT * FROM inspecciones WHERE id = ? AND fecha_eliminacion IS NULL',
            [req.params.id]
        );
        
        if (inspecciones.length === 0) {
            console.log('❌ Inspección no encontrada');
            req.flash('error', 'Inspección no encontrada');
            return res.redirect('/');
        }
        
        const inspeccion = inspecciones[0];
        
        // VERIFICACIÓN MODIFICADA: Si es admin, puede ver todas; si es conductor, puede ver cualquier inspección
        // (asumiendo que todos los conductores pueden completar cualquier inspección)
        if (req.session.user.rol === 'admin') {
            // Admin puede ver todas
            console.log('✅ Admin accediendo a inspección');
        } else if (req.session.user.rol === 'conductor') {
            // Conductores pueden ver cualquier inspección (según tu requerimiento)
            console.log('✅ Conductor accediendo a inspección');
        } else {
            console.log('❌ Rol no autorizado');
            req.flash('error', 'No tienes permiso para completar esta inspección');
            return res.redirect('/');
        }
        
        // Verificar que no tenga ya km de salida
        if (inspeccion.kilometraje_salida > 0) {
            console.log('⚠️ Inspección ya completada');
            req.flash('info', 'Esta inspección ya tiene registrado el kilometraje de salida');
            return res.redirect('/');
        }
        
        console.log('✅ Mostrando formulario de completar para inspección:', inspeccion.id);
        
        res.render('pages/completar-inspeccion', {
            title: 'Completar Inspección - Registrar Kilometraje de Salida',
            inspeccion: inspeccion,
            user: req.session.user,
            appName: process.env.APP_NAME || 'Sistema de Inspección Vehicular',
            formatoCodigo: process.env.FORMATO_CODIGO || 'GTH-F-75',
            appVersion: process.env.APP_VERSION || '2.0',
            currentYear: new Date().getFullYear()
        });
        
    } catch (error) {
        console.error('🔥 Error:', error);
        req.flash('error', 'Error al cargar el formulario');
        res.redirect('/');
    }
});

// ============================================
// RUTA PARA QUE EL CONDUCTOR COMPLETE INSPECCIÓN (POST) - CORREGIDA
// ============================================
app.post('/completar-inspeccion/:id', isAuthenticated, async (req, res) => {
    const inspeccionId = req.params.id;
    console.log('📝 Conductor completando inspección ID:', inspeccionId);
    console.log('📦 Datos recibidos:', req.body);
    
    try {
        const kilometrajeSalida = parseFloat(req.body.kilometraje_salida);
        
        if (isNaN(kilometrajeSalida) || kilometrajeSalida <= 0) {
            req.flash('error', 'Debe ingresar un kilometraje de salida válido');
            return res.redirect(`/completar-inspeccion/${inspeccionId}`);
        }
        
        // Obtener la inspección actual para validar
        const [inspecciones] = await db.pool.execute(
            'SELECT * FROM inspecciones WHERE id = ?',
            [inspeccionId]
        );
        
        if (inspecciones.length === 0) {
            req.flash('error', 'Inspección no encontrada');
            return res.redirect('/');
        }
        
        const inspeccion = inspecciones[0];
        
        // Validar permisos (similar al GET)
        if (req.session.user.rol !== 'admin' && req.session.user.rol !== 'conductor') {
            req.flash('error', 'No tienes permiso para completar esta inspección');
            return res.redirect('/');
        }
        
        // Validar que el km de salida sea mayor o igual al de entrada
        if (kilometrajeSalida < inspeccion.kilometraje_entrada) {
            req.flash('error', `El kilometraje de salida (${kilometrajeSalida}) no puede ser menor al de entrada (${inspeccion.kilometraje_entrada})`);
            return res.redirect(`/completar-inspeccion/${inspeccionId}`);
        }
        
        // Validar que la inspección no esté ya completada
        if (inspeccion.kilometraje_salida > 0) {
            req.flash('error', 'Esta inspección ya tiene registrado el kilometraje de salida');
            return res.redirect('/');
        }
        
        // Usar la función del modelo para completar
        const fechaSalida = new Date().toISOString().split('T')[0];
        const horaSalida = new Date().toLocaleTimeString('es-ES', {hour: '2-digit', minute:'2-digit', hour12: false});
        
        console.log('💾 Guardando km salida:', kilometrajeSalida, 'fecha:', fechaSalida, 'hora:', horaSalida);
        
        const [result] = await db.pool.execute(
            `UPDATE inspecciones 
             SET kilometraje_salida = ?,
                 distancia_recorrida = ? - kilometraje_entrada,
                 fecha_salida = ?,
                 hora_salida = ?,
                 estado = CASE 
                    WHEN tiene_defectos = 1 OR total_malo > 3 THEN 'con_defectos'
                    WHEN total_malo = 0 AND total_bueno > 0 THEN 'aprobado'
                    ELSE 'pendiente'
                 END,
                 updated_at = NOW()
             WHERE id = ? AND (kilometraje_salida = 0 OR kilometraje_salida IS NULL)`,
            [kilometrajeSalida, kilometrajeSalida, fechaSalida, horaSalida, inspeccionId]
        );
        
        console.log('✅ Resultado de la actualización:', result);
        
        if (result.affectedRows > 0) {
            console.log('✅ Inspección completada exitosamente');
            const distancia = (kilometrajeSalida - inspeccion.kilometraje_entrada).toFixed(1);
            req.flash('success', `✅ Inspección completada. Recorrido: ${distancia} km`);
            
            // Redirigir a página de éxito
            res.redirect(`/inspeccion-completada/${inspeccionId}`);
        } else {
            console.log('❌ No se actualizó ninguna fila');
            req.flash('error', 'No se pudo completar la inspección. Verifique que no esté ya completada.');
            res.redirect(`/completar-inspeccion/${inspeccionId}`);
        }
        
    } catch (error) {
        console.error('🔥 Error en POST completar:', error);
        req.flash('error', 'Error al completar: ' + error.message);
        res.redirect(`/completar-inspeccion/${inspeccionId}`);
    }
});

// ============================================
// RUTA DE ÉXITO PARA CONDUCTORES
// ============================================
app.get('/inspeccion-completada/:id', isAuthenticated, async (req, res) => {
    try {
        const [inspecciones] = await db.pool.execute(
            'SELECT * FROM inspecciones WHERE id = ?',
            [req.params.id]
        );
        
        const inspeccion = inspecciones[0] || {};
        
        res.render('pages/inspeccion-completada', {
            title: '✅ Inspección Completada',
            inspeccion: inspeccion,
            user: req.session.user,
            appName: process.env.APP_NAME || 'Sistema de Inspección Vehicular',
            currentYear: new Date().getFullYear()
        });
    } catch (error) {
        console.error('Error:', error);
        res.redirect('/');
    }
});

// ============================================
// RUTA GET PARA PÁGINA DE ÉXITO (unificada)
// ============================================
app.get('/inspeccion-exitosa', isAuthenticated, async (req, res) => {
    console.log('🎉 Mostrando página de éxito de inspección');
    
    try {
        let inspeccion = null;
        let inspeccionId = req.session.ultimaInspeccionId;
        
        // Si tenemos ID en sesión, buscar la inspección completa
        if (inspeccionId) {
            console.log('🔍 Buscando inspección ID:', inspeccionId);
            
            try {
                const [inspecciones] = await db.pool.execute(
                    'SELECT * FROM inspecciones WHERE id = ?',
                    [inspeccionId]
                );
                
                if (inspecciones.length > 0) {
                    inspeccion = inspecciones[0];
                    console.log('✅ Inspección encontrada:', inspeccion.codigo_inspeccion);
                }
            } catch (dbError) {
                console.error('❌ Error consultando BD:', dbError.message);
            }
        }
        
        // Si no encontramos la inspección, crear datos por defecto
        if (!inspeccion) {
            console.log('⚠️ Usando datos por defecto para página de éxito');
            const sessionData = req.session.ultimaInspeccionData || {};
            
            inspeccion = {
                id: inspeccionId || 'N/A',
                placa: sessionData.placa || 'N/A',
                nombre_conductor: sessionData.conductor || 'No especificado',
                empresa: sessionData.empresa || 'No especificada',
                tipo_vehiculo: 'No especificado',
                fecha_inspeccion: new Date().toISOString().split('T')[0],
                hora_inspeccion: new Date().toLocaleTimeString('es-ES', {hour: '2-digit', minute:'2-digit'}),
                codigo_inspeccion: sessionData.codigo || 'INS-' + Date.now().toString().slice(-8),
                kilometraje_entrada: 0,
                kilometraje_salida: 0,
                estado: 'pendiente'
            };
        }
        
        res.render('pages/inspeccion-exitosa', {
            title: '✅ Inspección Guardada Exitosamente',
            inspeccion: inspeccion,
            user: req.session.user
        });
        
    } catch (error) {
        console.error('🔥 Error en página de éxito:', error.message);
        req.flash('error', 'Error al cargar la página de éxito');
        res.redirect('/ver-inspecciones');
    }
});

// ============================================
// RUTA PARA VER INSPECCIONES (LISTADO)
// ============================================
app.get('/ver-inspecciones', isAuthenticated, async (req, res) => {
    try {
        const filters = {
            placa: req.query.placa,
            conductor: req.query.conductor,
            estado: req.query.estado,
            desde: req.query.desde,
            hasta: req.query.hasta
        };
        
        const inspecciones = await db.getInspecciones(filters);
        
        const estadisticas = {
            total: inspecciones.length,
            aprobadas: inspecciones.filter(i => i.estado === 'aprobado').length,
            con_defectos: inspecciones.filter(i => i.estado === 'con_defectos').length,
            pendientes: inspecciones.filter(i => i.estado === 'pendiente' && i.kilometraje_salida === 0).length,
            completadas: inspecciones.filter(i => i.kilometraje_salida > 0).length,
            tasa_aprobacion: inspecciones.length > 0 ? 
                Math.round((inspecciones.filter(i => i.estado === 'aprobado').length / inspecciones.length) * 100) : 0
        };
        
        res.render('pages/ver-inspecciones', {
            title: 'Inspecciones Registradas',
            inspecciones: inspecciones,
            user: req.session.user,
            filters: filters,
            estadisticas: estadisticas
        });
    } catch (error) {
        console.error('Error cargando inspecciones:', error);
        res.render('pages/ver-inspecciones', {
            title: 'Inspecciones Registradas',
            inspecciones: [],
            user: req.session.user,
            filters: {},
            estadisticas: { total: 0, aprobadas: 0, con_defectos: 0, pendientes: 0, completadas: 0, tasa_aprobacion: 0 }
        });
    }
});

// ============================================
// RUTA PARA DESCARGAR PDF DETALLADO (SOLO ADMIN)
// ============================================
app.get('/inspecciones/:id/informe-certificado', isAuthenticated, hasRole(['admin']), generarInformeDetallado);

// ============================================
// RUTAS CRUD PARA INSPECCIONES
// ============================================
// ============================================
// Ver detalle de inspección
// ============================================
app.get('/inspecciones/:id', isAuthenticated, async (req, res) => {
    try {
        const [inspecciones] = await db.pool.execute(
            `SELECT * FROM inspecciones WHERE id = ? AND fecha_eliminacion IS NULL`,
            [req.params.id]
        );
        
        if (inspecciones.length === 0) {
            req.flash('error', 'La inspección solicitada no existe');
            return res.redirect('/ver-inspecciones');
        }
        
        const inspeccion = inspecciones[0];
        
        const categorias = {
            niveles: [
                { campo: 'nivel_refrigerante', label: 'Líquido refrigerante', valor: inspeccion.nivel_refrigerante, obs: inspeccion.obs_nivel_refrigerante },
                { campo: 'nivel_frenos', label: 'Líquido de frenos', valor: inspeccion.nivel_frenos, obs: inspeccion.obs_nivel_frenos },
                { campo: 'nivel_aceite', label: 'Aceite motor', valor: inspeccion.nivel_aceite, obs: inspeccion.obs_nivel_aceite },
                { campo: 'nivel_hidraulico', label: 'Líquido hidráulico', valor: inspeccion.nivel_hidraulico, obs: inspeccion.obs_nivel_hidraulico },
                { campo: 'nivel_agua', label: 'Agua limpiavidrios', valor: inspeccion.nivel_agua, obs: inspeccion.obs_nivel_agua }
            ],
            pedales: [
                { campo: 'pedal_acelerador', label: 'Acelerador', valor: inspeccion.pedal_acelerador, obs: inspeccion.obs_pedal_acelerador },
                { campo: 'pedal_clutch', label: 'Clutch/Embrague', valor: inspeccion.pedal_clutch, obs: inspeccion.obs_pedal_clutch },
                { campo: 'pedal_freno', label: 'Freno', valor: inspeccion.pedal_freno, obs: inspeccion.obs_pedal_freno }
            ],
            luces: [
                { campo: 'luz_principales', label: 'Luces principales', valor: inspeccion.luz_principales, obs: inspeccion.obs_luz_principales },
                { campo: 'luz_direccionales', label: 'Direccionales', valor: inspeccion.luz_direccionales, obs: inspeccion.obs_luz_direccionales },
                { campo: 'luz_estacionarias', label: 'Estacionarias', valor: inspeccion.luz_estacionarias, obs: inspeccion.obs_luz_estacionarias },
                { campo: 'luz_stops', label: 'Stops/Frenos', valor: inspeccion.luz_stops, obs: inspeccion.obs_luz_stops },
                { campo: 'luz_testigos', label: 'Testigos tablero', valor: inspeccion.luz_testigos, obs: inspeccion.obs_luz_testigos },
                { campo: 'luz_reversa', label: 'Luz reversa', valor: inspeccion.luz_reversa, obs: inspeccion.obs_luz_reversa },
                { campo: 'luz_internas', label: 'Luces internas', valor: inspeccion.luz_internas, obs: inspeccion.obs_luz_internas }
            ],
            equipo: [
                { campo: 'equipo_extintor', label: 'Extintor', valor: inspeccion.equipo_extintor, obs: inspeccion.obs_equipo_extintor },
                { campo: 'equipo_fecha_extintor', label: 'Fecha venc. extintor', valor: inspeccion.equipo_fecha_extintor, obs: inspeccion.obs_equipo_fecha_extintor },
                { campo: 'equipo_llanta', label: 'Llanta repuesto', valor: inspeccion.equipo_llanta, obs: inspeccion.obs_equipo_llanta },
                { campo: 'equipo_senales', label: 'Señales reflectivas', valor: inspeccion.equipo_senales, obs: inspeccion.obs_equipo_senales },
                { campo: 'equipo_herramientas', label: 'Caja herramientas', valor: inspeccion.equipo_herramientas, obs: inspeccion.obs_equipo_herramientas },
                { campo: 'equipo_botiquin', label: 'Botiquín', valor: inspeccion.equipo_botiquin, obs: inspeccion.obs_equipo_botiquin },
                { campo: 'equipo_carreteras', label: 'Kit de Carreteras', valor: inspeccion.equipo_carreteras, obs: inspeccion.obs_equipo_carreteras },
                { campo: 'equipo_ambiental', label: 'Kit Ambiental', valor: inspeccion.equipo_ambiental, obs: inspeccion.obs_equipo_ambiental }
            ],
            varios: [
                { campo: 'varios_llantas', label: 'Llantas', valor: inspeccion.varios_llantas, obs: inspeccion.obs_varios_llantas },
                { campo: 'varios_bateria', label: 'Batería', valor: inspeccion.varios_bateria, obs: inspeccion.obs_varios_bateria },
                { campo: 'varios_rines', label: 'Rines', valor: inspeccion.varios_rines, obs: inspeccion.obs_varios_rines },
                { campo: 'varios_cinturones', label: 'Cinturones', valor: inspeccion.varios_cinturones, obs: inspeccion.obs_varios_cinturones },
                { campo: 'varios_pito_reversa', label: 'Pito reversa', valor: inspeccion.varios_pito_reversa, obs: inspeccion.obs_varios_pito_reversa },
                { campo: 'varios_pito', label: 'Pito', valor: inspeccion.varios_pito, obs: inspeccion.obs_varios_pito },
                { campo: 'varios_freno_emergencia', label: 'Freno emergencia', valor: inspeccion.varios_freno_emergencia, obs: inspeccion.obs_varios_freno_emergencia },
                { campo: 'varios_espejos', label: 'Espejos', valor: inspeccion.varios_espejos, obs: inspeccion.obs_varios_espejos },
                { campo: 'varios_carcasa', label: 'Carcasa luces', valor: inspeccion.varios_carcasa, obs: inspeccion.obs_varios_carcasa },
                { campo: 'varios_plumillas', label: 'Plumillas', valor: inspeccion.varios_plumillas, obs: inspeccion.obs_varios_plumillas },
                { campo: 'varios_tapizado', label: 'Tapizado', valor: inspeccion.varios_tapizado, obs: inspeccion.obs_varios_tapizado },
                { campo: 'varios_panoramico', label: 'Panorámico', valor: inspeccion.varios_panoramico, obs: inspeccion.obs_varios_panoramico },
                { campo: 'varios_radiotelefono', label: 'Radiotelefono', valor: inspeccion.varios_radiotelefono, obs: inspeccion.obs_varios_radiotelefono },
                { campo: 'varios_aire', label: 'Aire Acondicionado', valor: inspeccion.varios_aire, obs: inspeccion.obs_varios_aire },
                { campo: 'varios_vidrios_laterales', label: 'Vidrios Laterales', valor: inspeccion.varios_vidrios_laterales, obs: inspeccion.obs_varios_vidrios_laterales },
                { campo: 'varios_vidrio_trasero', label: 'Vidrio Trasero', valor: inspeccion.varios_vidrio_trasero, obs: inspeccion.obs_varios_vidrio_trasero },
                { campo: 'varios_tercer_stop', label: 'Tercer Stop', valor: inspeccion.varios_tercer_stop, obs: inspeccion.obs_varios_tercer_stop }
            ]
        };
        
        res.render('pages/detalle-inspeccion', { title: `Detalle - ${inspeccion.placa}`, inspeccion, categorias, user: req.session.user });
        
    } catch (error) {
        console.error('🔥 Error cargando detalle:', error);
        req.flash('error', 'Error al cargar la inspección');
        res.redirect('/ver-inspecciones');
    }
});

// ============================================
// RUTA PARA EDITAR INSPECCIÓN (GET)
// ============================================
app.get('/inspecciones/editar/:id', isAuthenticated, async (req, res) => {
    try {
        const [inspecciones] = await db.pool.execute('SELECT * FROM inspecciones WHERE id = ? AND fecha_eliminacion IS NULL', [req.params.id]);
        if (inspecciones.length === 0) { req.flash('error', 'La inspección no existe'); return res.redirect('/ver-inspecciones'); }
        
        const inspeccion = inspecciones[0];
        const user = req.session.user;
        const puedeEditar = ['admin', 'coordinador'].includes(user.rol) || (user.rol === 'conductor' && inspeccion.nombre_conductor === user.nombre_completo);
        
        if (!puedeEditar) { req.flash('error', 'No tienes permisos'); return res.redirect('/ver-inspecciones'); }
        
        res.render('pages/editar-inspeccion', {
            title: `Editar - ${inspeccion.placa}`, inspeccion, user, appName: process.env.APP_NAME || 'Sistema', formatoCodigo: process.env.FORMATO_CODIGO || 'GTH-F-75', currentYear: new Date().getFullYear()
        });
    } catch (error) {
        req.flash('error', 'Error cargando edición'); res.redirect('/ver-inspecciones');
    }
});

// ============================================
// RUTA PARA ACTUALIZAR INSPECCIÓN (POST)
// ============================================
app.post('/inspecciones/actualizar/:id', isAuthenticated, async (req, res) => {
    const inspeccionId = req.params.id;
    try {
        const [inspecciones] = await db.pool.execute('SELECT * FROM inspecciones WHERE id = ?', [inspeccionId]);
        if (inspecciones.length === 0) return res.redirect('/ver-inspecciones');
        
        // Calcular km
        const kilometrajeEntrada = parseFloat(req.body.kilometraje_entrada) || 0;
        const kilometrajeSalida = parseFloat(req.body.kilometraje_salida) || 0;
        const distanciaRecorrida = kilometrajeSalida - kilometrajeEntrada;
        
        // Calcular contadores
        const camposChequeo = [
            'nivel_refrigerante', 'nivel_frenos', 'nivel_aceite', 'nivel_hidraulico', 'nivel_agua', 'pedal_acelerador', 'pedal_clutch', 'pedal_freno',
            'luz_principales', 'luz_direccionales', 'luz_estacionarias', 'luz_stops', 'luz_testigos', 'luz_reversa', 'luz_internas',
            'equipo_extintor', 'equipo_fecha_extintor', 'equipo_llanta', 'equipo_senales', 'equipo_herramientas', 'equipo_botiquin', 'equipo_carreteras', 'equipo_ambiental',
            'varios_llantas', 'varios_bateria', 'varios_rines', 'varios_cinturones', 'varios_pito_reversa', 'varios_pito', 'varios_freno_emergencia', 'varios_espejos',
            'varios_carcasa', 'varios_plumillas', 'varios_tapizado', 'varios_panoramico', 'varios_radiotelefono', 'varios_aire', 'varios_vidrios_laterales', 'varios_vidrio_trasero', 'varios_tercer_stop'
        ];
        
        let totalBueno = 0, totalMalo = 0, totalNa = 0;
        camposChequeo.forEach(c => { const val = req.body[c]; if(val === 'BUENO') totalBueno++; else if(val === 'MALO') totalMalo++; else totalNa++; });
        
        const tiene_defectos = (req.body.defecto_frontal==='on' || req.body.defecto_trasero==='on' || req.body.defecto_lateral_izq==='on' || req.body.defecto_lateral_der==='on' || req.body.defecto_techo==='on' || req.body.defecto_interior==='on' || req.body.defecto_motor==='on' || req.body.defecto_chasis==='on') ? 1 : 0;
        
        let estado = req.body.estado || 'pendiente';
        if (tiene_defectos || totalMalo > 3) estado = 'con_defectos';
        else if (totalMalo === 0 && totalBueno > 0 && kilometrajeSalida > 0) estado = 'aprobado';
        
        // Ejecutar UPDATE masivo
        await db.pool.execute(
            `UPDATE inspecciones SET 
                placa=?, tipo_vehiculo=?, empresa=?, nombre_conductor=?, licencia_conductor=?, categoria_licencia=?, vigencia_licencia=?,
                doc_licencia_transito=?, doc_poliza_rcc=?, doc_poliza_todo_riesgo=?, doc_tarjeta_operacion=?,
                modelo_vehiculo=?, fecha_revision=?, fecha_vencimiento_soat=?, fecha_cambio_aceite=?,
                kilometraje_entrada=?, kilometraje_salida=?, distancia_recorrida=?, descripcion_defecto=?, observaciones_generales=?, estado=?,
                updated_at = NOW() WHERE id = ?`,
            [
                (req.body.placa||'').toUpperCase().trim(), req.body.tipo_vehiculo||'', req.body.empresa||'', req.body.nombre_conductor||'', req.body.licencia_conductor||'', req.body.categoria_licencia||'', req.body.vigencia_licencia||null,
                req.body.doc_licencia_transito||null, req.body.doc_poliza_rcc||null, req.body.doc_poliza_todo_riesgo||null, req.body.doc_tarjeta_operacion||null,
                req.body.modelo||'', req.body.fecha_revision||null, req.body.fecha_vencimiento_soat||null, req.body.fecha_cambio_aceite||null,
                kilometrajeEntrada, kilometrajeSalida, distanciaRecorrida, req.body.descripcion_defecto||'', req.body.observaciones_generales||'', estado, inspeccionId
            ]
        );
        
        // ACTUALIZAR TODOS LOS CAMPOS DE CHEQUEO UNO POR UNO
        let updateQuery = "UPDATE inspecciones SET tiene_defectos = ?, total_bueno = ?, total_malo = ?, total_na = ?";
        const updateParams = [tiene_defectos, totalBueno, totalMalo, totalNa];
        
        // Defectos
        ['defecto_frontal','defecto_trasero','defecto_lateral_izq','defecto_lateral_der','defecto_techo','defecto_interior','defecto_motor','defecto_chasis'].forEach(d => {
            updateQuery += `, ${d} = ?`; updateParams.push(req.body[d] === 'on' ? 1 : 0);
        });
        
        // Chequeos y Observaciones
        camposChequeo.forEach(c => {
            updateQuery += `, ${c} = ?, obs_${c} = ?`;
            updateParams.push(req.body[c] || 'NA', req.body[`obs_${c}`] || '');
        });
        
        updateQuery += " WHERE id = ?";
        updateParams.push(inspeccionId);
        
        await db.pool.execute(updateQuery, updateParams);
        
        req.flash('success', `Inspección actualizada exitosamente`);
        res.redirect(`/inspecciones/${inspeccionId}`);
    } catch (error) {
        console.error('🔥 Error actualizando:', error);
        req.flash('error', `Error al actualizar: ${error.message}`);
        res.redirect(`/inspecciones/editar/${inspeccionId}`);
    }
});

// ============================================
// RUTA PARA ELIMINAR INSPECCIÓN (soft delete)
// ============================================
app.post('/api/inspecciones/eliminar/:id', isAuthenticated, hasRole('admin'), async (req, res) => {
    try {
        await db.pool.execute(
            'UPDATE inspecciones SET fecha_eliminacion = NOW() WHERE id = ?',
            [req.params.id]
        );
        
        res.json({
            success: true,
            message: 'Inspección eliminada correctamente'
        });
    } catch (error) {
        console.error('Error eliminando inspección:', error);
        res.status(500).json({
            success: false,
            message: 'Error al eliminar la inspección'
        });
    }
});

// ============================================
// RUTA PARA FIRMAR COMO COORDINADOR (POST)
// ============================================
app.post('/inspecciones/:id/firmar-coordinador', isAuthenticated, async (req, res) => {
    const inspeccionId = req.params.id;
    console.log('📝 Procesando firma de coordinador para inspección ID:', inspeccionId);
    
    try {
        // Verificar que el usuario tiene permisos
        if (!['admin', 'coordinador', 'supervisor'].includes(req.session.user.rol)) {
            req.flash('error', 'No tienes permisos para firmar como coordinador');
            return res.redirect(`/inspecciones/${inspeccionId}`);
        }
        
        // Verificar que la inspección existe
        const [inspecciones] = await db.pool.execute(
            'SELECT * FROM inspecciones WHERE id = ? AND fecha_eliminacion IS NULL',
            [inspeccionId]
        );
        
        if (inspecciones.length === 0) {
            req.flash('error', 'La inspección no existe');
            return res.redirect('/ver-inspecciones');
        }
        
        const inspeccion = inspecciones[0];
        
        // Verificar que no esté ya firmada
        if (inspeccion.firma_coordinador && inspeccion.aceptacion_coordinador) {
            req.flash('error', 'Esta inspección ya ha sido firmada por un coordinador');
            return res.redirect(`/inspecciones/${inspeccionId}`);
        }
        
        // Validar datos recibidos
        if (!req.body.firma_coordinador || !req.body.cc_coordinador) {
            req.flash('error', 'El nombre y CC del coordinador son requeridos');
            return res.redirect(`/inspecciones/${inspeccionId}`);
        }
        
        if (!req.body.aceptacion_coordinador) {
            req.flash('error', 'Debe aceptar la verificación de la inspección');
            return res.redirect(`/inspecciones/${inspeccionId}`);
        }
        
        // Usar la función del modelo
        const result = await db.firmarCoordinador(inspeccionId, {
            firma_coordinador: req.body.firma_coordinador,
            cc_coordinador: req.body.cc_coordinador
        });
        
        if (result.success) {
            console.log('✅ Firma de coordinador registrada');
            req.flash('success', 'Firma del coordinador registrada exitosamente');
        } else {
            req.flash('error', 'No se pudo registrar la firma');
        }
        
        res.redirect(`/inspecciones/${inspeccionId}`);
        
    } catch (error) {
        console.error('🔥 Error al firmar como coordinador:', error);
        req.flash('error', 'Error al registrar la firma: ' + error.message);
        res.redirect(`/inspecciones/${inspeccionId}`);
    }
});

// ============================================
// RUTA DASHBOARD
// ============================================
app.get('/dashboard', isAuthenticated, isJefeOperativo, async (req, res) => {
    try {
        console.log('📊 Cargando dashboard para:', req.session.user.nombre_completo);
        
        // Obtener estadísticas
        const [totalResult] = await db.pool.execute(
            'SELECT COUNT(*) as total FROM inspecciones WHERE fecha_eliminacion IS NULL'
        );
        
        const [aprobadasResult] = await db.pool.execute(
            'SELECT COUNT(*) as total FROM inspecciones WHERE estado = "aprobado" AND fecha_eliminacion IS NULL'
        );
        
        const [conDefectosResult] = await db.pool.execute(
            'SELECT COUNT(*) as total FROM inspecciones WHERE estado = "con_defectos" AND fecha_eliminacion IS NULL'
        );
        
        const [pendientesResult] = await db.pool.execute(
            'SELECT COUNT(*) as total FROM inspecciones WHERE estado = "pendiente" AND fecha_eliminacion IS NULL'
        );
        
        // Obtener últimas 10 inspecciones
        const [ultimasInspecciones] = await db.pool.execute(
            `SELECT id, codigo_inspeccion, fecha_inspeccion, placa, nombre_conductor, empresa, estado,
                    kilometraje_entrada, kilometraje_salida
             FROM inspecciones 
             WHERE fecha_eliminacion IS NULL 
             ORDER BY created_at DESC 
             LIMIT 10`
        );
        
        const total = totalResult[0].total || 0;
        const aprobadas = aprobadasResult[0].total || 0;
        const con_defectos = conDefectosResult[0].total || 0;
        const pendientes = pendientesResult[0].total || 0;
        
        const estadisticas = {
            total_inspecciones: total,
            aprobadas: aprobadas,
            con_defectos: con_defectos,
            pendientes: pendientes,
            tasa_aprobacion: total > 0 ? Math.round((aprobadas / total) * 100) : 0
        };
        
        res.render('pages/dashboard', {
            title: 'Dashboard de Inspecciones',
            user: req.session.user,
            estadisticas: estadisticas,
            ultimasInspecciones: ultimasInspecciones
        });
        
    } catch (error) {
        console.error('🔥 Error cargando dashboard:', error);
        res.status(500).render('pages/500', {
            title: 'Error del servidor',
            error: 'Error al cargar el dashboard: ' + error.message
        });
    }
});

// ============================================
// RUTAS DE ADMINISTRACIÓN
// ============================================

// Gestión de usuarios
app.get('/admin/usuarios', isAuthenticated, hasRole(['admin']), async (req, res) => {
    try {
        const [usuarios] = await db.pool.execute(
            'SELECT id, username, nombre_completo, email, rol, departamento, activo FROM usuarios ORDER BY fecha_creacion DESC'
        );
        
        res.render('pages/admin/usuarios', {
            title: 'Gestión de Usuarios',
            usuarios: usuarios,
            user: req.session.user
        });
    } catch (error) {
        console.error('Error cargando usuarios:', error);
        res.status(500).render('pages/500', {
            title: 'Error del servidor',
            error: error.message
        });
    }
});

// ============================================
// RUTAS DE API
// ============================================

// Obtener inspecciones (API)
app.get('/api/inspecciones', isAuthenticated, async (req, res) => {
    try {
        const filters = {
            placa: req.query.placa,
            conductor: req.query.conductor,
            estado: req.query.estado,
            desde: req.query.desde,
            hasta: req.query.hasta
        };
        
        const inspecciones = await db.getInspecciones(filters);
        
        res.json({
            success: true,
            total: inspecciones.length,
            data: inspecciones
        });
        
    } catch (error) {
        res.status(500).json({
            success: false,
            message: 'Error obteniendo inspecciones: ' + error.message
        });
    }
});

// Obtener estadísticas (API)
app.get('/api/estadisticas', isAuthenticated, async (req, res) => {
    try {
        const [inspecciones] = await db.pool.execute(
            'SELECT COUNT(*) as total FROM inspecciones WHERE fecha_eliminacion IS NULL'
        );
        
        const [aprobadas] = await db.pool.execute(
            'SELECT COUNT(*) as total FROM inspecciones WHERE estado = "aprobado" AND fecha_eliminacion IS NULL'
        );
        
        const [conDefectos] = await db.pool.execute(
            'SELECT COUNT(*) as total FROM inspecciones WHERE estado = "con_defectos" AND fecha_eliminacion IS NULL'
        );
        
        res.json({
            success: true,
            data: {
                total_inspecciones: inspecciones[0].total || 0,
                aprobadas: aprobadas[0].total || 0,
                con_defectos: conDefectos[0].total || 0,
                tasa_aprobacion: inspecciones[0].total > 0 ? 
                    Math.round((aprobadas[0].total / inspecciones[0].total) * 100) : 0
            }
        });
        
    } catch (error) {
        console.error('Error obteniendo estadísticas:', error);
        res.json({
            success: true,
            data: {
                total_inspecciones: 0,
                aprobadas: 0,
                con_defectos: 0,
                tasa_aprobacion: 0
            }
        });
    }
});

// Exportar a Excel
app.get('/api/inspecciones/export/excel', isAuthenticated, async (req, res) => {
    try {
        const filters = {
            placa: req.query.placa,
            conductor: req.query.conductor,
            estado: req.query.estado,
            desde: req.query.desde,
            hasta: req.query.hasta
        };
        
        const inspecciones = await db.getInspecciones(filters);
        
        let csv = 'ID,Código,Fecha,Hora,Placa,Tipo Vehículo,Empresa,Conductor,Licencia,Estado,Kilometraje Entrada,Kilometraje Salida,Distancia\n';
        
        inspecciones.forEach(inspeccion => {
            const distancia = (inspeccion.kilometraje_salida - inspeccion.kilometraje_entrada).toFixed(1);
            csv += `${inspeccion.id},"${inspeccion.codigo_inspeccion}","${inspeccion.fecha_inspeccion}","${inspeccion.hora_inspeccion}","${inspeccion.placa}","${inspeccion.tipo_vehiculo}","${inspeccion.empresa}","${inspeccion.nombre_conductor}","${inspeccion.licencia_conductor}","${inspeccion.estado}",${inspeccion.kilometraje_entrada},${inspeccion.kilometraje_salida},"${distancia} km"\n`;
        });
        
        res.setHeader('Content-Type', 'text/csv');
        res.setHeader('Content-Disposition', 'attachment; filename="inspecciones.csv"');
        res.send(csv);
        
    } catch (error) {
        console.error('Error exportando inspecciones:', error);
        res.status(500).json({
            success: false,
            message: 'Error al exportar inspecciones'
        });
    }
});

// ============================================
// RUTAS DE DEBUG / TEST
// ============================================

// Probar conexión BD
app.get('/test-db', async (req, res) => {
    try {
        const result = await db.testConnection();
        
        if (result.success) {
            res.json({
                success: true,
                message: '✅ Conexión a base de datos exitosa',
                database: process.env.DB_NAME,
                timestamp: new Date().toISOString()
            });
        } else {
            throw new Error(result.message);
        }
    } catch (error) {
        res.status(500).json({
            success: false,
            message: '❌ Error en conexión a BD: ' + error.message,
            timestamp: new Date().toISOString()
        });
    }
});

// Debug usuarios
app.get('/debug/usuarios', async (req, res) => {
    try {
        const [usuarios] = await db.pool.execute(
            'SELECT id, username, password, nombre_completo, rol, activo FROM usuarios'
        );
        
        res.json({
            success: true,
            usuarios: usuarios,
            total: usuarios.length
        });
    } catch (error) {
        res.status(500).json({
            success: false,
            error: error.message
        });
    }
});

// ============================================
// MANEJO DE ERRORES
// ============================================

// 404 - Página no encontrada
app.use((req, res, next) => {
    console.log('⚠️ Ruta no encontrada:', req.path);
    res.status(404).render('pages/404', {
        title: 'Página no encontrada - 404',
        path: req.path
    });
});

// 500 - Error del servidor
app.use((err, req, res, next) => {
    console.error('🔥 Error del servidor:', err.stack);
    res.status(500).render('pages/500', {
        title: 'Error del servidor - 500',
        error: process.env.NODE_ENV === 'development' ? err.message : 'Ocurrió un error interno',
        stack: process.env.NODE_ENV === 'development' ? err.stack : null
    });
});

// ============================================
// INICIAR SERVIDOR
// ============================================
app.listen(PORT, () => {
    console.log(`
    ===========================================
    🚗 SISTEMA DE INSPECCIÓN VEHICULAR
    ===========================================
    ✅ Versión: ${process.env.APP_VERSION || '2.0'}
    ✅ Formato: ${process.env.FORMATO_CODIGO || 'GTH-F-75'}
    ✅ Puerto: ${PORT}
    ✅ Entorno: ${process.env.NODE_ENV || 'development'}
    ✅ Base de datos: ${process.env.DB_NAME || 'No configurada'}
    ===========================================
    🌐 URL: http://localhost:${PORT}
    ⏰  Iniciado: ${new Date().toLocaleString()}
    ===========================================
    `);
});