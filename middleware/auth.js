const db = require('../models/database');

// Middleware para verificar si el usuario está autenticado
function isAuthenticated(req, res, next) {
    if (req.session.user && req.session.user.id) {
        return next();
    }
    
    res.redirect('/?error=no-autenticado');
}

// Middleware para verificar roles (versión simplificada)
function hasRole(...roles) {
    return (req, res, next) => {
        if (!req.session.user) {
            return res.redirect('/?error=no-autenticado');
        }
        
        // Si pasa un array como primer argumento
        const allowedRoles = roles.length === 1 && Array.isArray(roles[0]) 
            ? roles[0] 
            : roles;
        
        if (!allowedRoles.includes(req.session.user.rol)) {
            return res.status(403).render('pages/403', {
                title: 'Acceso Denegado',
                message: `No tienes permisos para acceder a esta página. 
                         Tu rol actual es: ${req.session.user.rol}`,
                user: req.session.user
            });
        }
        
        next();
    };
}

// Middleware específico para cada rol
const isAdmin = (req, res, next) => {
    if (!req.session.user || req.session.user.rol !== 'admin') {
        return res.status(403).render('pages/403', {
            title: 'Acceso Denegado',
            message: 'Solo administradores pueden acceder a esta página.',
            user: req.session.user
        });
    }
    next();
};

const isJefeOperativo = hasRole('admin', 'coordinador', 'supervisor');

module.exports = {
    isAuthenticated,
    hasRole,
    isAdmin,
    isJefeOperativo
};