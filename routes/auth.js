const express = require('express');
const router = express.Router();
const bcrypt = require('bcryptjs');
const { pool } = require('../config/database');

// Login
router.post('/login', async (req, res) => {
    try {
        const { username, password } = req.body;
        
        // Buscar usuario
        const [users] = await pool.execute(
            'SELECT * FROM usuarios WHERE username = ? AND activo = 1',
            [username]
        );
        
        if (users.length === 0) {
            return res.status(401).json({
                success: false,
                message: 'Usuario o contraseña incorrectos'
            });
        }
        
        const user = users[0];
        
        // Verificar contraseña
        const validPassword = await bcrypt.compare(password, user.password);
        
        if (!validPassword) {
            return res.status(401).json({
                success: false,
                message: 'Usuario o contraseña incorrectos'
            });
        }
        
        // Guardar en sesión (sin la contraseña)
        req.session.user = {
            id: user.id,
            username: user.username,
            nombre_completo: user.nombre_completo,
            email: user.email,
            rol: user.rol
        };
        
        // Registrar log
        await pool.execute(
            'INSERT INTO logs_sistema (usuario_id, accion, ip_address, user_agent) VALUES (?, ?, ?, ?)',
            [user.id, 'login', req.ip, req.get('User-Agent')]
        );
        
        res.json({
            success: true,
            message: 'Login exitoso',
            user: req.session.user
        });
        
    } catch (error) {
        console.error('Error en login:', error);
        res.status(500).json({
            success: false,
            message: 'Error interno del servidor'
        });
    }
});

// Logout
router.get('/logout', (req, res) => {
    req.session.destroy();
    res.redirect('/');
});

module.exports = router;